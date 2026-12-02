-- Döviz kredisi: kredinin para birimi seçilebilir.
--
-- * Kredinin düzenli kalemi (recurring_items) kredinin para biriminde tutulur: amount = taksit (döviz).
-- * Tekrarların expected_amount değeri her zaman ana para biriminde (TL) kalır; projeksiyon, nakit akışı
--   ve hatırlatmalar değişmeden çalışır. Ödenmemiş tekrarlar kur güncellendikçe yeniden çevrilir.
-- * Taksit TL hesaptan ya da kredinin para birimindeki hesaptan ödenebilir. Döviz hesabından ödenince
--   hesaptan düşen tutar actual_fx'te (döviz) tutulur.

alter table loans add column currency char(3) not null default 'TRY';
alter table recurring_occurrences add column actual_fx numeric(14, 2) check (actual_fx > 0); -- döviz hesabından ödenen

-- ---------------------------------------------------------------------------
-- Hesap kuralı: düzenli kalemin hesabı TL ya da kalemin para biriminde olmalı
-- ---------------------------------------------------------------------------
create or replace function check_base_account_ref() returns trigger language plpgsql as $$
declare v_account uuid; v_base char(3); v_item_cur char(3); v_acc_cur char(3);
begin
  v_base := budget_base(new.budget_id);
  if tg_table_name = 'recurring_occurrences' then
    v_account := new.paid_from_account;
    select currency into v_item_cur from recurring_items where id = new.item_id;
  elsif tg_table_name = 'recurring_items' then
    v_account := new.account_id;
    v_item_cur := new.currency;
  else
    v_account := new.account_id;
    v_item_cur := v_base;
  end if;
  if v_account is null then return new; end if;
  v_acc_cur := account_currency(v_account);
  if v_acc_cur <> v_base and v_acc_cur <> coalesce(v_item_cur, v_base) then
    if v_item_cur is not null and v_item_cur <> v_base then
      raise exception 'taksit % ya da % hesabından ödenebilir', v_base, v_item_cur;
    end if;
    raise exception 'döviz hesabı burada kullanılamaz; % hesabı seç', v_base;
  end if;
  return new;
end $$;

drop trigger recurring_items_base_account on recurring_items;
create trigger recurring_items_base_account before insert or update of account_id, currency on recurring_items
  for each row execute function check_base_account_ref();

-- ---------------------------------------------------------------------------
-- Döviz kalemlerin tekrarları TL karşılığıyla
-- ---------------------------------------------------------------------------
create function set_occurrence_base() returns trigger language plpgsql as $$
declare it recurring_items;
begin
  select * into it from recurring_items where id = new.item_id;
  if it.currency <> budget_base(it.budget_id) and new.actual_amount is null then
    new.expected_amount := coalesce(to_base(it.amount, it.currency, it.budget_id), new.expected_amount);
  end if;
  return new;
end $$;
create trigger recurring_occurrences_fx before insert or update of expected_amount on recurring_occurrences
  for each row execute function set_occurrence_base();

-- Kur güncellenince ödenmemiş döviz tekrarlarını yeniden çevirir (saatlik)
create function refresh_fx_occurrences() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update recurring_occurrences o
     set expected_amount = to_base(i.amount, i.currency, i.budget_id), updated_at = now()
    from recurring_items i
   where i.id = o.item_id and i.currency <> budget_base(i.budget_id)
     and o.status = 'planned' and o.actual_amount is null
     and o.expected_amount is distinct from to_base(i.amount, i.currency, i.budget_id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function refresh_fx_occurrences() from public, anon, authenticated;
select cron.schedule('savoop-fx-occurrences', '19 * * * *', 'select public.refresh_fx_occurrences()');

-- ---------------------------------------------------------------------------
-- Bakiye: döviz hesabından ödenen taksit döviz tutarıyla düşer
-- ---------------------------------------------------------------------------
create or replace function account_balance(p_account uuid, p_as_of date default current_date) returns numeric
language sql stable as $$
  with a as (select * from accounts where id = p_account),
       d as (select find_default_cash_account(a.budget_id) as id from a)
  select a.opening_balance
       + coalesce((select sum(case t.kind when 'income' then t.amount when 'refund' then t.amount
                                          when 'expense' then -t.amount when 'card_payment' then -t.amount
                                          when 'transfer' then -t.amount else 0 end)
                     from transactions t
                    where t.account_id = a.id and t.deleted_at is null and t.occurred_on <= p_as_of), 0)
       + coalesce((select sum(coalesce(t.counter_amount, t.amount)) from transactions t
                    where t.counter_account_id = a.id and t.kind = 'transfer' and t.deleted_at is null
                      and t.occurred_on <= p_as_of), 0)
       + coalesce((select sum(case i.kind when 'income' then 1 else -1 end
                              * case when a.currency = budget_base(a.budget_id) then coalesce(o.actual_amount, o.expected_amount)
                                     else coalesce(o.actual_fx, i.amount) end)
                     from recurring_occurrences o
                     join recurring_items i on i.id = o.item_id and i.deleted_at is null
                    where o.status = 'paid' and o.statement_id is null and coalesce(o.paid_on, o.due_date) <= p_as_of
                      and coalesce(o.paid_from_account, i.account_id, (select id from d)) = a.id), 0)
       + coalesce((select sum(case pd.direction when 'borrowed' then pd.amount else -pd.amount end)
                     from personal_debts pd where pd.account_id = a.id and pd.issued_on <= p_as_of), 0)
       + coalesce((select sum(case pd.direction when 'lent' then dp.amount else -dp.amount end)
                     from debt_payments dp join personal_debts pd on pd.id = dp.debt_id
                    where dp.account_id = a.id and dp.paid_on <= p_as_of), 0)
    from a
$$;

-- ---------------------------------------------------------------------------
-- Kredi ekleme, kapama, taksit ödeme
-- ---------------------------------------------------------------------------
drop function add_loan(uuid, text, numeric, numeric, int, date, numeric, text, loan_kind, uuid);
create function add_loan(
  p_budget uuid, p_name text, p_principal numeric, p_payment numeric, p_term int, p_first_due date,
  p_monthly_rate numeric default null, p_lender text default null, p_kind loan_kind default 'consumer',
  p_account uuid default null, p_currency char(3) default null
) returns uuid
language plpgsql as $$
declare v_item uuid; v_id uuid; v_before int; v_cur char(3) := coalesce(upper(p_currency), budget_base(p_budget));
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'kredi adı gerekli'; end if;
  if p_principal is null or p_principal <= 0 then raise exception 'çekilen tutar sıfırdan büyük olmalı'; end if;
  if p_payment is null or p_payment <= 0 then raise exception 'taksit tutarı sıfırdan büyük olmalı'; end if;
  if p_term is null or p_term < 1 then raise exception 'vade en az 1 ay olmalı'; end if;
  perform check_currency(v_cur);
  if v_cur <> budget_base(p_budget) and fx_rate(v_cur, budget_base(p_budget)) is null then
    raise exception '% için kur bulunamadı', v_cur;
  end if;
  if p_account is not null and not exists (
       select 1 from accounts where id = p_account and budget_id = p_budget and kind in ('bank', 'cash')) then
    raise exception 'taksit bir nakit ya da vadesiz hesaptan ödenmeli';
  end if;

  select count(*) into v_before
    from generate_series(0, p_term - 1) k
   where clamp_day(extract(year from (p_first_due + make_interval(months => k)))::int,
                   extract(month from (p_first_due + make_interval(months => k)))::int,
                   extract(day from p_first_due)::int) < current_date;

  insert into recurring_items (budget_id, kind, name, amount, currency, estimate_method, day_of_month, start_date,
                               months_count, account_id, shift_to_business_day)
  values (p_budget, 'fixed_expense', trim(p_name), p_payment, v_cur, 'fixed', extract(day from p_first_due)::int, p_first_due,
          p_term, p_account, true)
  returning id into v_item;
  perform generate_occurrences(v_item, (p_first_due + make_interval(months => p_term))::date, current_date);

  insert into loans (budget_id, recurring_item_id, name, lender, kind, principal, monthly_rate, term_count, payment,
                     first_due, paid_before, currency)
  values (p_budget, v_item, trim(p_name), nullif(trim(p_lender), ''), p_kind, p_principal, p_monthly_rate, p_term,
          p_payment, p_first_due, v_before, v_cur)
  returning id into v_id;
  return v_id;
end $$;

-- Erken kapama: tutar ödenen hesabın para biriminde (TL ya da kredinin dövizi)
create or replace function close_loan(p_loan uuid, p_on date, p_amount numeric, p_account uuid default null) returns void
language plpgsql as $$
declare l loans; v_account uuid; v_cur char(3);
begin
  select * into l from loans where id = p_loan;
  if not found then raise exception 'kredi bulunamadı'; end if;
  if not can_edit_budget(l.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'kapama tutarı sıfırdan büyük olmalı'; end if;
  v_account := coalesce(p_account, (select account_id from recurring_items where id = l.recurring_item_id),
                        default_cash_account(l.budget_id));
  v_cur := account_currency(v_account);
  if v_cur <> budget_base(l.budget_id) and v_cur <> l.currency then
    raise exception 'kredi % ya da % hesabından kapatılabilir', budget_base(l.budget_id), l.currency;
  end if;
  delete from recurring_occurrences
   where item_id = l.recurring_item_id and due_date >= p_on and status = 'planned' and actual_amount is null;
  update recurring_items set end_date = p_on - 1 where id = l.recurring_item_id;
  insert into transactions (budget_id, account_id, kind, occurred_on, amount, currency, amount_base, description, created_by)
  values (l.budget_id, v_account, 'expense', p_on, p_amount, v_cur, p_amount, 'Kredi kapama: ' || l.name, auth.uid());
  update loans set closed_on = p_on where id = p_loan;
end $$;

-- Taksit öde: tutar ödeyen hesabın para biriminde; boşsa taksit (dövizde taksit, TL'de güncel karşılığı)
create or replace function pay_loan_installment(p_loan uuid, p_from_account uuid default null, p_paid_on date default current_date,
                                                p_amount numeric default null) returns date
language plpgsql as $$
declare l loans; o recurring_occurrences; it recurring_items; v_from uuid; v_fx boolean;
begin
  select * into l from loans where id = p_loan;
  if not found then raise exception 'kredi bulunamadı'; end if;
  if not can_edit_budget(l.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if l.closed_on is not null then raise exception 'bu kredi kapatılmış'; end if;
  select * into it from recurring_items where id = l.recurring_item_id;
  v_from := coalesce(p_from_account, it.account_id, default_cash_account(l.budget_id));
  perform check_source_account(l.budget_id, v_from);
  select * into o from recurring_occurrences
   where item_id = l.recurring_item_id and status = 'planned'
   order by due_date limit 1;
  if not found then raise exception 'ödenecek taksit kalmadı'; end if;
  if p_amount is not null and p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  -- döviz kredisi, kredinin para birimindeki hesaptan ödeniyor
  v_fx := l.currency <> budget_base(l.budget_id) and account_currency(v_from) = l.currency;
  update recurring_occurrences
     set status = 'paid',
         actual_fx = case when v_fx then round(coalesce(p_amount, it.amount), 2) end,
         actual_amount = case when v_fx then to_base(coalesce(p_amount, it.amount), l.currency, l.budget_id)
                              else round(coalesce(p_amount, actual_amount, expected_amount), 2) end,
         paid_from_account = v_from, paid_on = p_paid_on
   where id = o.id;
  return o.due_date;
end $$;

drop function loan_overview(uuid, date);
create function loan_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, name text, lender text, kind loan_kind, principal numeric, monthly_rate numeric,
               term_count smallint, payment numeric, first_due date, paid_count int, next_due date,
               account_id uuid, account_name text, closed_on date, currency char(3), fx_rate numeric)
language sql stable as $$
  select l.id, l.name, l.lender, l.kind, l.principal, l.monthly_rate, l.term_count, l.payment, l.first_due,
         l.paid_before + (select count(*)::int from recurring_occurrences o
                           where o.item_id = l.recurring_item_id and (o.status = 'paid' or o.due_date < p_today)),
         (select min(o.due_date) from recurring_occurrences o
           where o.item_id = l.recurring_item_id and o.status = 'planned' and o.due_date >= p_today),
         i.account_id, a.name, l.closed_on, l.currency, fx_rate(l.currency, budget_base(p_budget))
    from loans l
    join recurring_items i on i.id = l.recurring_item_id
    left join accounts a on a.id = i.account_id
   where l.budget_id = p_budget
   order by l.closed_on nulls first, l.first_due
$$;

-- Transfer ekranı: kredinin sıradaki taksiti kredinin para biriminde
drop function transfer_targets(uuid, date);
create function transfer_targets(p_budget uuid, p_today date default current_date)
returns table (kind text, id uuid, name text, detail text, amount numeric, due_date date, currency char(3))
language sql stable as $$
  select 'account', a.id, a.name,
         case a.kind when 'cash' then 'Nakit' when 'bank' then 'Vadesiz' else 'Vadeli' end, account_balance(a.id, p_today), null::date,
         a.currency
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash', 'savings') and a.deleted_at is null and not a.is_archived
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
         case when l.currency = budget_base(p_budget) then coalesce(o.actual_amount, o.expected_amount) else i.amount end,
         o.due_date, l.currency
    from loans l
    join recurring_items i on i.id = l.recurring_item_id
    cross join lateral (select * from recurring_occurrences x
                         where x.item_id = l.recurring_item_id and x.status = 'planned'
                         order by x.due_date limit 1) o
   where l.budget_id = p_budget and l.closed_on is null
  union all
  select 'debt', d.id, d.person, 'Kalan borç', v.remaining, d.due_date, d.currency
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed' and v.remaining > 0
  order by 1, 6 nulls last, 3
$$;

notify pgrst, 'reload schema';
