-- Cari hesap: sürekli para alışverişi olan kişi ya da kurum. Bakiye artıysa karşı taraf bize, eksiyse biz ona borçluyuz.
-- Para alıp verme transferdir; veresiye alınan / karşı tarafın bizim için ödediği gider, ondan doğan alacak gelir olarak yazılır.
-- 'other' hiç kullanılmamıştı; yeni değer eklemek yerine adı değişir (aynı işlemde kullanılabilsin).
alter type account_kind rename value 'other' to 'party';
alter table accounts add column party_type text;
alter table accounts add constraint accounts_party_type check (
  case when kind = 'party' then party_type is not null and party_type in ('person', 'company') else party_type is null end);

create function add_party(p_budget uuid, p_name text, p_type text default 'person', p_opening numeric default 0, p_currency char(3) default null)
returns uuid language plpgsql set search_path = public as $$
declare v_id uuid; v_cur char(3) := coalesce(upper(p_currency), budget_base(p_budget));
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hesap adı gerekli'; end if;
  perform check_currency(v_cur);
  insert into accounts (budget_id, kind, party_type, name, currency, opening_balance, sort_order)
  values (p_budget, 'party', coalesce(p_type, 'person'), trim(p_name), v_cur, coalesce(round(p_opening, 2), 0),
          (select coalesce(max(sort_order), 0) + 1 from accounts where budget_id = p_budget))
  returning id into v_id;
  return v_id;
end $$;

-- para birimi yalnızca hareketsiz caride değişir (accounts_currency_guard)
create function update_party(p_party uuid, p_name text, p_type text, p_opening numeric, p_currency char(3) default null)
returns void language plpgsql set search_path = public as $$
declare a accounts;
begin
  select * into a from accounts where id = p_party and kind = 'party' and deleted_at is null;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hesap adı gerekli'; end if;
  update accounts set name = trim(p_name), party_type = coalesce(p_type, party_type), opening_balance = coalesce(round(p_opening, 2), 0),
         currency = coalesce(upper(p_currency), currency)
   where id = p_party;
end $$;

create function party_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, name text, party_type text, currency char(3), balance numeric, balance_base numeric, opening_balance numeric,
               exclude_from_stats boolean, display_order int, movement_count bigint, last_on date)
language sql stable set search_path = public as $$
  select a.id, a.name, a.party_type, a.currency, b.bal, to_base(b.bal, a.currency, p_budget), a.opening_balance, a.exclude_from_stats, a.display_order,
         m.n, m.last_on
    from accounts a
    cross join lateral (select account_balance(a.id, p_today) as bal) b
    cross join lateral (select count(*) as n, max(t.occurred_on) as last_on from transactions t
                         where (t.account_id = a.id or t.counter_account_id = a.id) and t.deleted_at is null) m
   where a.budget_id = p_budget and a.kind = 'party' and a.deleted_at is null and not a.is_archived
   order by coalesce(a.display_order, a.sort_order), a.created_at
$$;

-- Cari, transferin iki ucunda ve kart / kredi ödemesinin kaynağında olabilir (borcumu o ödedi)
CREATE OR REPLACE FUNCTION public.add_transfer(p_from uuid, p_to uuid, p_amount numeric, p_occurred_on date DEFAULT CURRENT_DATE, p_description text DEFAULT NULL::text, p_counter_amount numeric DEFAULT NULL::numeric)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
declare f accounts; t accounts; v_id uuid; v_base char(3); v_amount_base numeric;
begin
  select * into f from accounts where id = p_from;
  select * into t from accounts where id = p_to;
  if f.id is null or t.id is null then raise exception 'hesap bulunamadı'; end if;
  if f.budget_id <> t.budget_id then raise exception 'hesaplar aynı bütçede olmalı'; end if;
  if not can_edit_budget(f.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if f.id = t.id then raise exception 'gönderen ve alan hesap farklı olmalı'; end if;
  if f.kind not in ('bank', 'cash', 'savings', 'party') or t.kind not in ('bank', 'cash', 'savings', 'party') then
    raise exception 'transfer yalnızca nakit, vadesiz ve vadeli hesaplar arasında yapılır';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  v_base := budget_base(f.budget_id);

  if f.currency = t.currency then
    p_counter_amount := null;
    v_amount_base := to_base(p_amount, f.currency, f.budget_id);
  else
    if p_counter_amount is null or p_counter_amount <= 0 then
      raise exception 'para birimleri farklı: % hesabına geçen % tutarını yaz', t.name, t.currency;
    end if;
    v_amount_base := case when f.currency = v_base then p_amount
                          when t.currency = v_base then p_counter_amount
                          else to_base(p_amount, f.currency, f.budget_id) end;
  end if;
  if v_amount_base is null then raise exception '% için kur bulunamadı', f.currency; end if;

  insert into transactions (budget_id, account_id, counter_account_id, kind, occurred_on, amount, counter_amount, currency,
                            fx_rate, amount_base, description, created_by)
  values (f.budget_id, f.id, t.id, 'transfer', p_occurred_on, p_amount, round(p_counter_amount, 2), f.currency,
          round(v_amount_base / p_amount, 8), v_amount_base,
          coalesce(nullif(trim(p_description), ''), 'Transfer'), auth.uid())
  returning id into v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.check_source_account(p_budget uuid, p_account uuid)
 RETURNS void
 LANGUAGE plpgsql
 STABLE
AS $function$
begin
  if p_account is null or not exists (
       select 1 from accounts where id = p_account and budget_id = p_budget and kind in ('bank', 'cash', 'savings', 'party')
          and deleted_at is null) then
    raise exception 'paranın çıktığı hesap nakit, vadesiz ya da vadeli bir hesap olmalı';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.transfer_targets(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(kind text, id uuid, name text, detail text, amount numeric, due_date date, currency character)
 LANGUAGE sql
 STABLE
AS $function$
  select q.* from (
  select 'account', a.id, a.name,
         case a.kind when 'cash' then 'Nakit' when 'bank' then 'Vadesiz' when 'party' then 'Cari' else 'Vadeli' end, account_balance(a.id, p_today), null::date,
         a.currency
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash', 'savings', 'party') and a.deleted_at is null and not a.is_archived
  union all
  select 'card', a.id, a.name,
         'Toplam borç ' || tr_money(coalesce(sum(t.remaining), 0)),
         (select t2.remaining from card_statements s2 join v_statement_totals t2 on t2.statement_id = s2.id
           where s2.card_account_id = a.id and s2.status <> 'paid' and t2.remaining > 0 and s2.statement_date <= p_today
           order by s2.due_date limit 1),
         (select s2.due_date from card_statements s2 join v_statement_totals t2 on t2.statement_id = s2.id
           where s2.card_account_id = a.id and s2.status <> 'paid' and t2.remaining > 0
           order by s2.due_date limit 1),
         a.currency
    from accounts a
    left join card_statements s on s.card_account_id = a.id and s.status <> 'paid'
    left join v_statement_totals t on t.statement_id = s.id and t.remaining > 0
   where a.budget_id = p_budget and a.kind = 'credit_card' and a.deleted_at is null and not a.is_archived
   group by a.id, a.name, a.sort_order, a.currency
  union all
  select 'loan', l.id, l.name, 'Sıradaki taksit',
         case when l.currency = budget_base(p_budget) then coalesce(o.actual_amount, o.expected_amount)
              else loan_installment_fx(l.id, o.due_date) end,
         o.due_date, l.currency
    from loans l
    cross join lateral (select * from recurring_occurrences x
                         where x.item_id = l.recurring_item_id and x.status = 'planned'
                         order by x.due_date limit 1) o
   where l.budget_id = p_budget and l.closed_on is null
  union all
  select 'debt', d.id, d.person, 'Kalan borç', v.remaining, d.due_date, d.currency
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed' and v.remaining > 0 and not d.is_archived
  ) q(kind, id, name, detail, amount, due_date, currency)
  left join accounts oa on oa.id = q.id and q.kind = 'account'
  order by q.kind, q.due_date nulls last, coalesce(oa.display_order, oa.sort_order), q.name
$function$;

-- İstatistik dışı ve arşiv, hesaplardaki gibi; bakiyesi olan cari de arşivlenebilir
CREATE OR REPLACE FUNCTION public.set_account_excluded(p_account uuid, p_excluded boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare a accounts;
begin
  select * into a from accounts where id = p_account and kind in ('bank', 'cash', 'credit_card', 'party') and deleted_at is null;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  update accounts set exclude_from_stats = p_excluded where id = p_account;
end $function$;

CREATE OR REPLACE FUNCTION public.set_account_archived(p_account uuid, p_archived boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare a accounts; v_default uuid; v_is_default boolean;
begin
  select * into a from accounts where id = p_account and kind in ('bank', 'cash', 'credit_card', 'party') and deleted_at is null;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if a.is_archived = p_archived then return; end if;

  if not p_archived then
    -- sona eklenir: geri gelen hesap varsayılan hesabın yerini almaz
    update accounts set is_archived = false,
           sort_order = (select coalesce(max(sort_order), 0) + 1 from accounts where budget_id = a.budget_id)
     where id = p_account;
    return;
  end if;

  v_default := find_default_cash_account(a.budget_id);
  v_is_default := v_default is not distinct from p_account;
  if exists (select 1 from recurring_items i join recurring_occurrences o on o.item_id = i.id
              where i.budget_id = a.budget_id and i.deleted_at is null and i.is_active and o.status = 'planned'
                and (o.due_date >= current_date or o.statement_id is null)
                and (i.account_id = p_account or (v_is_default and i.account_id is null)))
     or exists (select 1 from planned_items p where p.budget_id = a.budget_id and p.transaction_id is null
                   and (p.account_id = p_account or (v_is_default and p.account_id is null)))
     or exists (select 1 from savings_goals g where g.account_id = p_account) then
    raise exception 'bu hesaba bağlı ödeme ya da hedef var';
  end if;
  if a.kind = 'credit_card' and exists (
       select 1 from card_statements s join v_statement_totals t on t.statement_id = s.id
        where s.card_account_id = p_account and s.status <> 'paid' and t.remaining > 0.005) then
    raise exception 'borcu olan kart arşivlenemez';
  end if;
  if v_is_default then
    if not exists (select 1 from accounts x where x.budget_id = a.budget_id and x.id <> p_account and x.kind in ('bank', 'cash')
                      and x.deleted_at is null and not x.is_archived and x.currency = budget_base(a.budget_id)) then
      raise exception 'son açık hesap arşivlenemez';
    end if;
    -- hesabı seçilmeden ödenmiş kayıtlar bu hesapta kalsın, yeni varsayılana geçmesin
    update recurring_occurrences o set paid_from_account = p_account
      from recurring_items i
     where i.id = o.item_id and i.budget_id = a.budget_id and i.account_id is null
       and o.paid_from_account is null and o.statement_id is null and o.status = 'paid';
  end if;
  update accounts set is_archived = true where id = p_account;
end $function$;

-- Net varlık: artı bakiyeli cariler alacağa, eksi bakiyeliler borca girer; nakde katılmaz
CREATE OR REPLACE FUNCTION public.net_worth_parts(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(part text, amount numeric)
 LANGUAGE sql
 STABLE
AS $function$
  select 'liquid', coalesce(sum(to_base(account_balance(a.id, p_today), a.currency, p_budget)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived and not a.exclude_from_stats
  union all
  select 'deposits', coalesce(sum(to_base(account_balance(a.id, p_today), a.currency, p_budget)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind = 'savings' and a.deleted_at is null and not a.is_archived
  union all
  select 'holdings', coalesce(sum(round(h.quantity * h.unit_price, 2)), 0) from holdings h where h.budget_id = p_budget
  union all
  select 'receivables', coalesce(sum(to_base(v.remaining, d.currency, p_budget)), 0) + coalesce((
           select sum(to_base(b.bal, a.currency, p_budget)) from accounts a cross join lateral (select account_balance(a.id, p_today) as bal) b
            where a.budget_id = p_budget and a.kind = 'party' and a.deleted_at is null and not a.is_archived and not a.exclude_from_stats and b.bal > 0), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'lent' and not d.is_archived and not d.exclude_from_stats
  union all
  select 'cards', -coalesce(sum(d.debt), 0) from card_debts(p_budget, p_today) d where not stats_excluded(d.card_id)
  union all
  select 'payables', -coalesce(sum(to_base(v.remaining, d.currency, p_budget)), 0) + coalesce((
           select sum(to_base(b.bal, a.currency, p_budget)) from accounts a cross join lateral (select account_balance(a.id, p_today) as bal) b
            where a.budget_id = p_budget and a.kind = 'party' and a.deleted_at is null and not a.is_archived and not a.exclude_from_stats and b.bal < 0), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed' and not d.is_archived and not d.exclude_from_stats
$function$;

-- Nakit akışı: cariye verilen / cariden alınan para nakdi değiştirir (hesaplar arası transfer değiştirmez)
CREATE OR REPLACE FUNCTION public.cash_flow(p_budget uuid, p_from date DEFAULT CURRENT_DATE, p_days integer DEFAULT 45)
 RETURNS TABLE(day date, kind text, title text, amount numeric, balance numeric)
 LANGUAGE sql
 STABLE
AS $function$
  with dflt as (select find_default_cash_account(p_budget) as id),
  start as (
    select coalesce(sum(to_base(account_balance(a.id, p_from - 1), a.currency, p_budget)), 0) as bal
      from accounts a
     where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived and not a.exclude_from_stats
  ),
  ev as (
    select coalesce(o.paid_on, o.due_date) as day, i.kind::text as kind, i.name as title,
           case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount) as amount
      from recurring_occurrences o
      join recurring_items i on i.id = o.item_id and i.deleted_at is null
     where o.budget_id = p_budget and o.status in ('planned', 'paid') and o.statement_id is null
       and not stats_excluded(coalesce(o.paid_from_account, i.account_id, (select id from dflt)))
       and coalesce(o.paid_on, o.due_date) between p_from and p_from + p_days
    union all
    select s.due_date, 'card_due', a.name, -t.remaining
      from card_statements s
      join accounts a on a.id = s.card_account_id
      join v_statement_totals t on t.statement_id = s.id
     where s.budget_id = p_budget and s.status <> 'paid' and t.remaining > 0 and not stats_excluded(s.card_account_id)
       and s.due_date between p_from and p_from + p_days
    union all
    select t.occurred_on, t.kind::text, coalesce(t.description, 'İşlem'),
           case t.kind when 'income' then t.amount_base when 'refund' then t.amount_base
                       when 'expense' then -t.amount_base when 'card_payment' then -t.amount_base else 0 end
      from transactions t
      join accounts a on a.id = t.account_id and a.kind in ('bank', 'cash')
     where t.budget_id = p_budget and t.deleted_at is null and t.kind <> 'transfer' and not a.exclude_from_stats
       and t.occurred_on between p_from and p_from + p_days
    union all
    select t.occurred_on, 'debt_issue', p.name, case when p.id = t.counter_account_id then -t.amount_base else t.amount_base end
      from transactions t
      join accounts p on p.id in (t.account_id, t.counter_account_id) and p.kind = 'party'
      join accounts a on a.id in (t.account_id, t.counter_account_id) and a.kind in ('bank', 'cash')
     where t.budget_id = p_budget and t.deleted_at is null and t.kind = 'transfer' and not a.exclude_from_stats
       and t.occurred_on between p_from and p_from + p_days
    union all
    select d.due_date, case d.direction when 'borrowed' then 'debt_out' else 'debt_in' end,
           case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end,
           to_base(case d.direction when 'borrowed' then -v.remaining else v.remaining end, d.currency, p_budget)
      from personal_debts d join v_debt_balances v on v.debt_id = d.id
     where d.budget_id = p_budget and v.remaining > 0 and not d.is_archived and not d.exclude_from_stats and d.due_date between p_from and p_from + p_days
    union all
    select d.issued_on, 'debt_issue',
           case d.direction when 'borrowed' then d.person || ' · alınan borç' else d.person || ' · verilen borç' end,
           to_base(case d.direction when 'borrowed' then d.amount else -d.amount end, d.currency, p_budget)
      from personal_debts d
     where d.budget_id = p_budget and d.account_id is not null and not stats_excluded(d.account_id) and d.issued_on between p_from and p_from + p_days
    union all
    select p.paid_on, 'debt_payment',
           case d.direction when 'lent' then d.person || ' · tahsilat' else d.person || ' · geri ödeme' end,
           to_base(case d.direction when 'lent' then p.amount else -p.amount end, d.currency, p_budget)
      from debt_payments p join personal_debts d on d.id = p.debt_id
     where p.budget_id = p_budget and p.account_id is not null and not stats_excluded(p.account_id) and p.paid_on between p_from and p_from + p_days
    union all
    select p.due_date, case p.kind when 'income' then 'planned_in' else 'planned_out' end, p.name,
           case p.kind when 'income' then p.amount else -p.amount end
      from planned_items p
     where p.budget_id = p_budget and p.transaction_id is null and p.certainty = 'expected' and not stats_excluded(coalesce(p.account_id, (select id from dflt)))
       and not exists (select 1 from credit_cards cc where cc.account_id = p.account_id)
       and p.due_date between p_from and p_from + p_days
  )
  select ev.day, ev.kind, ev.title, round(ev.amount, 2),
         round((select bal from start) + sum(ev.amount) over (order by ev.day, ev.amount desc, ev.title
                                                              rows between unbounded preceding and current row), 2)
    from ev
   where ev.amount <> 0
   order by ev.day, ev.amount desc, ev.title
$function$;

notify pgrst, 'reload schema';
