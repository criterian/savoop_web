-- Kişisel borç / alacak: istatistik dışı tutma ve arşiv (hesaplardaki gibi).
-- Bir hesaba işlenmiş verilen/alınan para ve geri ödemeler gerçek para hareketidir: hesap bakiyesi ve nakit akışında kalır.
alter table personal_debts
  add column exclude_from_stats boolean not null default false,
  add column is_archived boolean not null default false;

create function set_debt_excluded(p_debt uuid, p_excluded boolean) returns void language plpgsql set search_path = public as $$
declare d personal_debts;
begin
  select * into d from personal_debts where id = p_debt;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(d.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  update personal_debts set exclude_from_stats = p_excluded where id = p_debt;
end $$;

-- Kalanı olan kayıt da arşivlenebilir: tahsil edilemeyen alacak listede kalmak zorunda değil
create function set_debt_archived(p_debt uuid, p_archived boolean) returns void language plpgsql set search_path = public as $$
declare d personal_debts;
begin
  select * into d from personal_debts where id = p_debt;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(d.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  update personal_debts set is_archived = p_archived where id = p_debt;
end $$;

-- Toplamlar istatistik dışı kayıtları, listeler ve takvim arşivdekileri saymaz

create or replace FUNCTION public.debt_overview(p_budget uuid)
 RETURNS TABLE(id uuid, person text, direction debt_direction, amount numeric, paid numeric, remaining numeric, issued_on date, due_date date, account_id uuid, account_name text, note text, last_paid_on date, currency character, remaining_base numeric)
 LANGUAGE sql
 STABLE
AS $function$
  select d.id, d.person, d.direction, d.amount, v.paid, v.remaining, d.issued_on, d.due_date, d.account_id, a.name, d.note,
         (select max(p.paid_on) from debt_payments p where p.debt_id = d.id),
         d.currency, to_base(v.remaining, d.currency, d.budget_id)
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
    left join accounts a on a.id = d.account_id
   where d.budget_id = p_budget and not d.is_archived
   order by v.remaining = 0, d.due_date nulls last, d.issued_on desc
$function$;

create or replace FUNCTION public.net_worth_parts(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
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
  select 'receivables', coalesce(sum(to_base(v.remaining, d.currency, p_budget)), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'lent' and not d.is_archived and not d.exclude_from_stats
  union all
  select 'cards', -coalesce(sum(d.debt), 0) from card_debts(p_budget, p_today) d where not stats_excluded(d.card_id)
  union all
  select 'payables', -coalesce(sum(to_base(v.remaining, d.currency, p_budget)), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed' and not d.is_archived and not d.exclude_from_stats
$function$;

create or replace FUNCTION public.cash_flow(p_budget uuid, p_from date DEFAULT CURRENT_DATE, p_days integer DEFAULT 45)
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

create or replace FUNCTION public.upcoming_payments(p_budget uuid, p_from date DEFAULT CURRENT_DATE, p_days integer DEFAULT 30)
 RETURNS TABLE(due_date date, kind text, title text, account_name text, amount numeric, original_due_date date, is_estimate boolean)
 LANGUAGE sql
 STABLE
AS $function$
  select s.due_date, 'card_due', a.name, a.name, t.remaining, s.original_due_date, s.imported_total is null
    from card_statements s
    join accounts a on a.id = s.card_account_id
    join v_statement_totals t on t.statement_id = s.id
   where s.budget_id = p_budget and s.status <> 'paid'
     and s.due_date between p_from and p_from + p_days and t.remaining > 0
  union all
  select s.statement_date, 'card_statement', a.name, a.name, t.total, null, true
    from card_statements s
    join accounts a on a.id = s.card_account_id
    join v_statement_totals t on t.statement_id = s.id
   where s.budget_id = p_budget and s.status = 'open'
     and s.statement_date between p_from and p_from + p_days
  union all
  select o.due_date, i.kind::text, i.name, acc.name, coalesce(o.actual_amount, o.expected_amount), null,
         o.actual_amount is null and i.estimate_method <> 'fixed'
    from recurring_occurrences o
    join recurring_items i on i.id = o.item_id
    left join accounts acc on acc.id = i.account_id
   where o.budget_id = p_budget and o.statement_id is null and o.status = 'planned'
     and i.kind <> 'income' and i.deleted_at is null
     and o.due_date between p_from and p_from + p_days
  union all
  select d.due_date, case d.direction when 'borrowed' then 'debt_out' else 'debt_in' end,
         case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end
           || case when d.currency <> budget_base(p_budget) then ' (' || d.currency || ')' else '' end,
         null, to_base(v.remaining, d.currency, p_budget), null, d.currency <> budget_base(p_budget)
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and v.remaining > 0 and not d.is_archived and d.due_date between p_from and p_from + p_days
  union all
  select p.due_date, 'planned', p.name, acc.name, p.amount, null, false
    from planned_items p
    left join accounts acc on acc.id = p.account_id
   where p.budget_id = p_budget and p.kind = 'expense' and p.transaction_id is null and p.certainty = 'expected'
     and p.due_date between p_from and p_from + p_days
  union all
  -- vadeli hesap vade sonu (bakiye + beklenen net faiz), TL karşılığı
  select o.deposit_end, 'deposit_due', o.name, o.name, to_base(o.balance + o.expected_interest, o.currency, p_budget), null, true
    from deposit_overview(p_budget, p_from) o
   where o.deposit_end between p_from and p_from + p_days
  union all
  -- KMH ödeme günü: bugün KMH kullanılıyorsa kullanılan tutar (TL karşılığı)
  select k.d, 'overdraft_due', a.name, a.name, to_base(-b.bal, a.currency, p_budget), null, true
    from accounts a
    cross join lateral (select account_balance(a.id, p_from) as bal) b
    cross join lateral (
      select clamp_day(extract(year from m)::int, extract(month from m)::int, a.overdraft_due_day) as d
        from generate_series(date_trunc('month', p_from), (p_from + p_days)::timestamp, interval '1 month') m
    ) k
   where a.budget_id = p_budget and a.kind = 'bank' and a.deleted_at is null and not a.is_archived
     and a.overdraft_due_day is not null and b.bal < 0
     and k.d between p_from and p_from + p_days
   order by 1, 2
$function$;

create or replace FUNCTION public.transfer_targets(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(kind text, id uuid, name text, detail text, amount numeric, due_date date, currency character)
 LANGUAGE sql
 STABLE
AS $function$
  select q.* from (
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
   where d.budget_id = p_budget and d.direction = 'borrowed' and v.remaining > 0 and not d.is_archived
  ) q(kind, id, name, detail, amount, due_date, currency)
  left join accounts oa on oa.id = q.id and q.kind = 'account'
  order by q.kind, q.due_date nulls last, coalesce(oa.display_order, oa.sort_order), q.name
$function$;

notify pgrst, 'reload schema';
