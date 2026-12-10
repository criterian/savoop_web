-- Kredi ödeme planı: eşit taksitli dışındaki krediler (eşit anaparalı / azalan, artan-azalan taksitli, elle düzenlenmiş).
-- Plan uygulamada hesaplanır ve taksit taksit loan_schedule'a yazılır; kredinin aylık tekrarları
-- tutarlarını buradan alır (estimate_occurrence). Planı olmayan kredi eskisi gibi sabit taksitlidir.

alter table loans
  add column plan_type text not null default 'annuity' check (plan_type in ('annuity', 'equal_principal', 'step', 'custom')),
  add column step_rate numeric(8,6) check (step_rate between -0.9 and 5),
  add column step_every smallint check (step_every between 1 and 120);

create table loan_schedule (
  loan_id uuid not null references loans(id) on delete cascade,
  seq smallint not null check (seq >= 1),
  amount numeric(14,2) not null check (amount >= 0),
  principal_part numeric(14,2) not null,
  interest_part numeric(14,2) not null,
  primary key (loan_id, seq)
);

alter table loan_schedule enable row level security;
create policy loan_schedule_read on loan_schedule for select to authenticated
  using (exists (select 1 from loans l where l.id = loan_id and is_budget_member(l.budget_id)));
create policy loan_schedule_insert on loan_schedule for insert to authenticated
  with check (exists (select 1 from loans l where l.id = loan_id and can_edit_budget(l.budget_id)));
create policy loan_schedule_delete on loan_schedule for delete to authenticated
  using (exists (select 1 from loans l where l.id = loan_id and can_edit_budget(l.budget_id)));
grant select, insert, delete on loan_schedule to authenticated;

-- Taksit sırası: ilk taksitten bu yana geçen ay + 1. İş gününe kayma ayı geçirdiyse (31 Oca → 2 Şub) bir geri alınır.
create or replace function loan_seq(p_first date, p_due date) returns int
language sql immutable as $$
  select ((extract(year from p_due) - extract(year from p_first)) * 12 + extract(month from p_due) - extract(month from p_first))::int
         + 1
         - case when extract(day from p_due) + 15 < extract(day from p_first) then 1 else 0 end;
$$;

create or replace function estimate_occurrence(p_item uuid, p_due date) returns numeric
language plpgsql stable as $$
declare it recurring_items; v numeric;
begin
  -- planlı kredi taksiti
  select s.amount into v
    from loans l join loan_schedule s on s.loan_id = l.id and s.seq = loan_seq(l.first_due, p_due)
   where l.recurring_item_id = p_item;
  if v is not null then return v; end if;

  select * into it from recurring_items where id = p_item;
  if it.estimate_method in ('fixed', 'manual') then
    return it.amount;
  end if;

  if it.estimate_method = 'same_month_last_year' then
    select actual_amount into v from recurring_occurrences
     where item_id = p_item and actual_amount is not null
       and date_trunc('month', due_date) = date_trunc('month', p_due - interval '1 year');
    if v is not null then return v; end if;
  end if;

  select avg(actual_amount) into v from (
    select actual_amount from recurring_occurrences
     where item_id = p_item and actual_amount is not null and due_date < p_due
     order by due_date desc
     limit case when it.estimate_method = 'last' then 1 else 3 end) x;

  return round(coalesce(v, it.amount, 0), 2);
end $$;

-- Planı kaydet. p_rows: [{seq, amount, principal, interest}] (vade kadar satır); 'annuity' ve boş satırlarla plan silinir.
create or replace function set_loan_schedule(p_loan uuid, p_plan text, p_step_rate numeric, p_step_every int, p_rows jsonb)
returns void
language plpgsql as $$
declare l loans; v_n int;
begin
  select * into l from loans where id = p_loan;
  if not found then raise exception 'kredi bulunamadı'; end if;
  if not can_edit_budget(l.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_plan not in ('annuity', 'equal_principal', 'step', 'custom') then raise exception 'geçersiz ödeme planı'; end if;

  delete from loan_schedule where loan_id = p_loan;

  if p_rows is not null and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0 then
    v_n := jsonb_array_length(p_rows);
    if v_n <> l.term_count then raise exception 'ödeme planı vade kadar taksit içermeli'; end if;
    insert into loan_schedule (loan_id, seq, amount, principal_part, interest_part)
    select p_loan, (r ->> 'seq')::int, round((r ->> 'amount')::numeric, 2),
           round(coalesce((r ->> 'principal')::numeric, 0), 2), round(coalesce((r ->> 'interest')::numeric, 0), 2)
      from jsonb_array_elements(p_rows) r;
    if (select count(distinct seq) from loan_schedule where loan_id = p_loan and seq between 1 and v_n) <> v_n then
      raise exception 'ödeme planı vade kadar taksit içermeli';
    end if;
    if exists (select 1 from loan_schedule where loan_id = p_loan and amount < 0) then
      raise exception 'tutar sıfır ya da daha büyük olmalı';
    end if;
  elsif p_plan <> 'annuity' then
    raise exception 'ödeme planı vade kadar taksit içermeli';
  end if;

  update loans
     set plan_type = p_plan,
         step_rate = case when p_plan = 'step' then p_step_rate end,
         step_every = case when p_plan = 'step' then p_step_every end
   where id = p_loan;

  -- planlı tekrarların tahminleri plana göre tazelenir (gerçek tutarı girilmişlere dokunulmaz)
  perform refresh_item_estimates(l.recurring_item_id);
end $$;

revoke execute on function set_loan_schedule(uuid, text, numeric, int, jsonb) from public, anon;
grant execute on function set_loan_schedule(uuid, text, numeric, int, jsonb) to authenticated;

drop function loan_overview(uuid, date);
create function loan_overview(p_budget uuid, p_today date default current_date)
returns table(id uuid, name text, lender text, kind loan_kind, principal numeric, monthly_rate numeric, term_count smallint,
              payment numeric, first_due date, paid_count integer, next_due date, account_id uuid, account_name text,
              closed_on date, currency character, fx_rate numeric, plan_type text, step_rate numeric, step_every smallint)
language sql stable as $$
  select l.id, l.name, l.lender, l.kind, l.principal, l.monthly_rate, l.term_count, l.payment, l.first_due,
         l.paid_before + (select count(*)::int from recurring_occurrences o
                           where o.item_id = l.recurring_item_id and (o.status = 'paid' or o.due_date < p_today)),
         (select min(o.due_date) from recurring_occurrences o
           where o.item_id = l.recurring_item_id and o.status = 'planned' and o.due_date >= p_today),
         i.account_id, a.name, l.closed_on, l.currency, fx_rate(l.currency, budget_base(p_budget)),
         l.plan_type, l.step_rate, l.step_every
    from loans l
    join recurring_items i on i.id = l.recurring_item_id
    left join accounts a on a.id = i.account_id
   where l.budget_id = p_budget
   order by l.closed_on nulls first, l.first_due
$$;

-- Döviz kredisinde sıradaki taksit de plandan gelir
create or replace function loan_installment_fx(p_loan uuid, p_due date) returns numeric
language sql stable as $$
  select coalesce(
    (select s.amount from loans l join loan_schedule s on s.loan_id = l.id and s.seq = loan_seq(l.first_due, p_due) where l.id = p_loan),
    (select i.amount from loans l join recurring_items i on i.id = l.recurring_item_id where l.id = p_loan));
$$;

create or replace function transfer_targets(p_budget uuid, p_today date default current_date)
returns table(kind text, id uuid, name text, detail text, amount numeric, due_date date, currency character)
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
   where d.budget_id = p_budget and d.direction = 'borrowed' and v.remaining > 0
  order by 1, 6 nulls last, 3
$$;

create or replace function pay_loan_installment(p_loan uuid, p_from_account uuid default null, p_paid_on date default current_date, p_amount numeric default null)
returns date
language plpgsql as $$
declare l loans; o recurring_occurrences; it recurring_items; v_from uuid; v_fx boolean; v_due numeric;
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
  v_due := coalesce(p_amount, loan_installment_fx(l.id, o.due_date));
  update recurring_occurrences
     set status = 'paid',
         actual_fx = case when v_fx then round(v_due, 2) end,
         actual_amount = case when v_fx then to_base(v_due, l.currency, l.budget_id)
                              else round(coalesce(p_amount, actual_amount, expected_amount), 2) end,
         paid_from_account = v_from, paid_on = p_paid_on
   where id = o.id;
  return o.due_date;
end $$;

notify pgrst, 'reload schema';
