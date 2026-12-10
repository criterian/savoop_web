-- Kartın güncel borcu: kart uygulamaya eklenmeden önce oluşmuş borç.
--  · Kesilmiş ama ödenmemiş son ekstre: bankanın ekstre tutarı (imported_total) ve isteğe bağlı asgari tutar.
--  · Bu dönem (henüz kesilmemiş) için devreden tutar (carried_amount): ekstre toplamına eklenir,
--    işlem olmadığı için harcama ve kategori raporlarına girmez.

alter table card_statements
  add column carried_amount numeric(14, 2) check (carried_amount is null or carried_amount >= 0);
alter table card_statements
  add constraint card_statements_imported_total_check check (imported_total is null or imported_total >= 0),
  add constraint card_statements_min_payment_check check (min_payment is null or min_payment >= 0);

-- Toplama devreden tutar eklenir; asgari tutar girildiyse tahmin yerine o kullanılır.
-- Sütun sırası korunur (bağımlı fonksiyonlar için); yeni sütun en sonda.
create or replace view v_statement_totals with (security_invoker = true) as
select s.id as statement_id, s.budget_id, s.card_account_id, s.statement_date, s.due_date,
       coalesce(tx.total, 0)  as purchases,
       coalesce(ins.total, 0) as installments,
       coalesce(oc.total, 0)  as recurring,
       c.total,
       coalesce(s.min_payment, round(c.total * effective_min_payment_rate(s.card_account_id), 2)) as min_payment_estimate,
       coalesce(pay.total, 0) as paid,
       greatest(c.total - coalesce(pay.total, 0), 0) as remaining,
       coalesce(s.carried_amount, 0) as carried
  from card_statements s
  left join lateral (select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end) total
                       from transactions t
                      where t.statement_id = s.id and t.deleted_at is null and t.occurrence_id is null
                        and t.kind in ('expense', 'refund')) tx on true
  left join lateral (select sum(i.amount) total from installments i
                      where i.statement_id = s.id and i.status <> 'cancelled') ins on true
  left join lateral (select sum(coalesce(o.actual_amount, o.expected_amount)) total from recurring_occurrences o
                      where o.statement_id = s.id and o.status <> 'skipped') oc on true
  left join lateral (select sum(t.amount_base) total from transactions t
                      where t.statement_id = s.id and t.deleted_at is null and t.kind = 'card_payment') pay on true
  cross join lateral (select coalesce(s.imported_total,
                                      coalesce(tx.total, 0) + coalesce(ins.total, 0) + coalesce(oc.total, 0)
                                      + coalesce(s.carried_amount, 0)) as total) c;

-- Kartın güncel borç bilgisi (formu doldurmak için): son kesilen ekstre ve içinde bulunulan dönem.
create or replace function card_balance(p_card uuid, p_today date default current_date)
returns table (last_statement_date date, last_due_date date, last_total numeric, last_min numeric, last_paid numeric,
               open_statement_date date, open_due_date date, open_carried numeric)
language plpgsql stable as $$
declare bid uuid; prev record; cur record;
begin
  select budget_id into bid from credit_cards where account_id = p_card;
  if not found or not is_budget_member(bid) then
    raise exception 'kart bulunamadı';
  end if;
  select * into cur from card_cycle_for_date(p_card, p_today);
  select * into prev from card_cycle_for_date(p_card, p_today, -1);
  return query
    select prev.statement_date, prev.due_date, ps.imported_total, ps.min_payment, coalesce(pt.paid, 0),
           cur.statement_date, cur.due_date, cs.carried_amount
      from (select 1) x
      left join card_statements ps on ps.card_account_id = p_card and ps.statement_date = prev.statement_date
      left join v_statement_totals pt on pt.statement_id = ps.id
      left join card_statements cs on cs.card_account_id = p_card and cs.statement_date = cur.statement_date;
end $$;

-- Güncel borcu kaydet. Boş bırakılan alan temizlenir.
-- p_last_total: kesilmiş son ekstrenin bankadaki tutarı (ödenmediyse) · p_last_min: asgari tutar
-- p_open: bu dönem şimdiye kadar biriken tutar (uygulamaya ayrıca girilmeyecek harcamalar)
create or replace function set_card_balance(
  p_card uuid, p_last_total numeric default null, p_last_min numeric default null, p_open numeric default null
) returns void
language plpgsql as $$
declare bid uuid; sid uuid; prev record;
begin
  select budget_id into bid from credit_cards where account_id = p_card;
  if not found then raise exception 'kart bulunamadı'; end if;
  if not can_edit_budget(bid) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(p_last_total, 0) < 0 or coalesce(p_last_min, 0) < 0 or coalesce(p_open, 0) < 0 then
    raise exception 'tutar negatif olamaz';
  end if;
  if p_last_min is not null and p_last_total is null then raise exception 'asgari tutar için ekstre tutarı gerekli'; end if;
  if p_last_min > p_last_total then raise exception 'asgari tutar ekstre tutarından büyük olamaz'; end if;

  -- son kesilen ekstre: yalnızca tutar girildiyse oluşturulur
  select * into prev from card_cycle_for_date(p_card, current_date, -1);
  if nullif(p_last_total, 0) is not null then
    sid := ensure_statement(p_card, current_date, -1);
    update card_statements set imported_total = round(p_last_total, 2), min_payment = round(p_last_min, 2)
     where id = sid;
  else
    update card_statements set imported_total = null, min_payment = null
     where card_account_id = p_card and statement_date = prev.statement_date;
  end if;

  sid := ensure_statement(p_card, current_date);
  update card_statements set carried_amount = round(nullif(p_open, 0), 2) where id = sid;

  -- ödenen tutar yeni toplamı karşılıyorsa durum güncellenir
  update card_statements s
     set status = case when t.remaining <= 0.005 and t.paid > 0 then 'paid'
                       when t.paid > 0 then 'partially_paid' else 'open' end::statement_status
    from v_statement_totals t
   where t.statement_id = s.id and s.card_account_id = p_card
     and s.statement_date in (prev.statement_date, (select statement_date from card_statements where id = sid));
end $$;

-- Kesim / son ödeme günü değişince elle girilen tutarlar, aynı ayda son ödemesi olan yeni ekstreye taşınır
create or replace function relink_card(p_card uuid) returns void
language plpgsql as $$
declare p record; m record; nd date; sid uuid;
begin
  for m in select * from card_statements
            where card_account_id = p_card and (imported_total is not null or carried_amount is not null) loop
    select statement_date into nd
      from card_cycle_for_due_month(p_card, extract(year from m.original_due_date)::int, extract(month from m.original_due_date)::int);
    if nd is distinct from m.statement_date then
      sid := ensure_statement(p_card, nd);
      update card_statements
         set imported_total = coalesce(imported_total, m.imported_total), min_payment = coalesce(min_payment, m.min_payment),
             carried_amount = coalesce(carried_amount, m.carried_amount)
       where id = sid;
      update card_statements set imported_total = null, min_payment = null, carried_amount = null where id = m.id;
    end if;
  end loop;

  update transactions set occurred_on = occurred_on
   where account_id = p_card and kind in ('expense', 'refund') and deleted_at is null;
  for p in select id from installment_plans where card_account_id = p_card and status <> 'cancelled' loop
    perform generate_installments(p.id);
  end loop;
  update recurring_occurrences o set statement_id = ensure_statement(p_card, o.due_date)
    from recurring_items i
   where i.id = o.item_id and i.account_id = p_card;
  update transactions t set statement_id = ensure_statement(p_card, t.occurred_on)
   where t.counter_account_id = p_card and t.kind = 'card_payment'
     and not exists (select 1 from card_statements s where s.id = t.statement_id);
  delete from card_statements s
   where s.card_account_id = p_card
     and s.imported_total is null and s.carried_amount is null
     and not exists (select 1 from transactions t where t.statement_id = s.id)
     and not exists (select 1 from installments i where i.statement_id = s.id)
     and not exists (select 1 from recurring_occurrences o where o.statement_id = s.id);
  perform ensure_statement(p_card, current_date);
end $$;

revoke execute on function card_balance(uuid, date) from public, anon;
revoke execute on function set_card_balance(uuid, numeric, numeric, numeric) from public, anon;
grant execute on function card_balance(uuid, date) to authenticated;
grant execute on function set_card_balance(uuid, numeric, numeric, numeric) to authenticated;

notify pgrst, 'reload schema';
