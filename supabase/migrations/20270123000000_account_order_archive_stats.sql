-- Hesap ve kartlar: elle sıralama, istatistik dışı tutma ve arşiv.
-- Sıra ayrı sütunda: sort_order varsayılan hesabı belirler, hesabı seçilmemiş kayıtlar oraya yazılır; değişirse bakiyeler kayar.
alter table accounts add column display_order int, add column exclude_from_stats boolean not null default false;

create function stats_excluded(p_account uuid) returns boolean language sql stable set search_path = public as $$
  select coalesce((select exclude_from_stats from accounts where id = p_account), false)
$$;

create function reorder_accounts(p_budget uuid, p_ids uuid[]) returns void language plpgsql set search_path = public as $$
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  update accounts a set display_order = x.ord
    from unnest(p_ids) with ordinality x(id, ord)
   where a.id = x.id and a.budget_id = p_budget;
end $$;

create function set_account_excluded(p_account uuid, p_excluded boolean) returns void language plpgsql set search_path = public as $$
declare a accounts;
begin
  select * into a from accounts where id = p_account and kind in ('bank', 'cash', 'credit_card') and deleted_at is null;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  update accounts set exclude_from_stats = p_excluded where id = p_account;
end $$;

-- Arşivlenen hesap listelerden ve seçimlerden çıkar, geçmiş işlemleri kalır.
-- Bekleyen ödemesi ya da borcu olan arşivlenmez: takibi kaybolurdu.
create function set_account_archived(p_account uuid, p_archived boolean) returns void language plpgsql set search_path = public as $$
declare a accounts; v_default uuid; v_is_default boolean;
begin
  select * into a from accounts where id = p_account and kind in ('bank', 'cash', 'credit_card') and deleted_at is null;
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
end $$;

-- Toplamlar, raporlar ve projeksiyon istatistik dışı hesapları saymaz

create or replace FUNCTION public.account_overview(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(id uuid, kind account_kind, name text, currency character, balance numeric, overdraft_limit numeric, overdraft_rate numeric, balance_checked_on date, is_default boolean, balance_base numeric)
 LANGUAGE sql
 STABLE
AS $function$
  select a.id, a.kind, a.name, a.currency, b.bal, a.overdraft_limit, a.overdraft_rate,
         a.balance_checked_on, a.id = find_default_cash_account(p_budget), to_base(b.bal, a.currency, p_budget)
    from accounts a
    cross join lateral (select account_balance(a.id, p_today) as bal) b
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
   order by coalesce(a.display_order, a.sort_order), a.created_at
$function$;

create or replace FUNCTION public.liquidity(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(balance numeric, overdraft_limit numeric)
 LANGUAGE sql
 STABLE
AS $function$
  select coalesce(sum(to_base(account_balance(a.id, p_today), a.currency, p_budget)), 0),
         coalesce(sum(to_base(a.overdraft_limit, a.currency, p_budget)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived and not a.exclude_from_stats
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
   where d.budget_id = p_budget and d.direction = 'lent'
  union all
  select 'cards', -coalesce(sum(d.debt), 0) from card_debts(p_budget, p_today) d where not stats_excluded(d.card_id)
  union all
  select 'payables', -coalesce(sum(to_base(v.remaining, d.currency, p_budget)), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed'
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
     where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days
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

create or replace FUNCTION public.transaction_summary(p_budget uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_kinds text[] DEFAULT NULL::text[], p_accounts uuid[] DEFAULT NULL::uuid[], p_categories uuid[] DEFAULT NULL::uuid[], p_search text DEFAULT NULL::text, p_min numeric DEFAULT NULL::numeric, p_max numeric DEFAULT NULL::numeric, p_member uuid DEFAULT NULL::uuid, p_recurring boolean DEFAULT false)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with f as (
    select t.*, coalesce(c.parent_id, c.id) as top_id
      from transaction_rows(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories, p_search, p_min, p_max, p_member, p_recurring) t
      left join categories c on c.id = t.category_id
     where (coalesce(cardinality(p_accounts), 0) > 0 or not stats_excluded(t.account_id))
  ), cat as (
    select f.top_id, sum(case when f.kind = 'refund' then -f.amount_base else f.amount_base end) as spent
      from f where f.kind in ('expense', 'refund')
     group by f.top_id
  ), acc as (
    select f.account_id, sum(case when f.kind = 'refund' then -f.amount_base else f.amount_base end) as spent
      from f where f.kind in ('expense', 'refund')
     group by f.account_id
  )
  select json_build_object(
    'count', (select count(*) from transaction_rows(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories, p_search, p_min, p_max, p_member, p_recurring)),
    'expense', coalesce((select sum(case when kind = 'refund' then -amount_base else amount_base end)
                           from f where kind in ('expense', 'refund')), 0),
    'income', coalesce((select sum(amount_base) from f where kind = 'income'), 0),
    'transfers', coalesce((select sum(amount_base) from f where kind in ('transfer', 'card_payment')), 0),
    'by_category', coalesce((
      select json_agg(json_build_object('category_id', cat.top_id, 'name', coalesce(c.name, 'Kategorisiz'), 'amount', cat.spent)
                      order by cat.spent desc)
        from cat left join categories c on c.id = cat.top_id
       where cat.spent > 0), '[]'),
    'by_account', coalesce((
      select json_agg(json_build_object('account_id', acc.account_id, 'name', a.name, 'kind', a.kind, 'amount', acc.spent)
                      order by acc.spent desc)
        from acc join accounts a on a.id = acc.account_id
       where acc.spent > 0), '[]')
  )
$function$;

create or replace FUNCTION public.transaction_trend(p_budget uuid, p_from date, p_to date, p_bucket text DEFAULT 'day'::text, p_kinds text[] DEFAULT NULL::text[], p_accounts uuid[] DEFAULT NULL::uuid[], p_categories uuid[] DEFAULT NULL::uuid[], p_search text DEFAULT NULL::text, p_min numeric DEFAULT NULL::numeric, p_max numeric DEFAULT NULL::numeric, p_member uuid DEFAULT NULL::uuid, p_recurring boolean DEFAULT false)
 RETURNS TABLE(bucket date, expense numeric, income numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with f as (
    select t.occurred_on, t.kind, t.amount_base
      from transaction_rows(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories, p_search, p_min, p_max, p_member, p_recurring) t
     where (coalesce(cardinality(p_accounts), 0) > 0 or not stats_excluded(t.account_id))
  ), bounds as (
    select date_trunc(p_bucket, coalesce(p_from, (select min(occurred_on) from f)))::date as b0,
           date_trunc(p_bucket, coalesce(p_to, (select max(occurred_on) from f)))::date as b1
  ), buckets as (
    select generate_series(b0, b1, ('1 ' || p_bucket)::interval)::date as bucket from bounds where b0 is not null
  )
  select b.bucket,
         coalesce(sum(case f.kind when 'expense' then f.amount_base when 'refund' then -f.amount_base end), 0),
         coalesce(sum(case when f.kind = 'income' then f.amount_base end), 0)
    from buckets b
    left join f on date_trunc(p_bucket, f.occurred_on)::date = b.bucket
   where p_bucket in ('day', 'week', 'month')
   group by b.bucket
   order by b.bucket
$function$;

create or replace FUNCTION public.category_average(p_budget uuid, p_category uuid, p_period_start date, p_today date, p_cash boolean)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare b budgets; first_txn date; n int; spent numeric; ps date;
begin
  select * into b from budgets where id = p_budget;
  select min(occurred_on) into first_txn from transactions
   where budget_id = p_budget and deleted_at is null;
  if first_txn is null then return 0; end if;

  -- geriye doğru en fazla 3 tam dönem, ilk işlemden öncesine gitmeden
  n := 0; spent := 0;
  ps := least(p_period_start, (budget_period(b.period_start_day, p_today)).period_start);
  for i in 1..3 loop
    ps := (budget_period(b.period_start_day, ps - 1)).period_start;
    exit when (budget_period(b.period_start_day, ps)).period_end < first_txn;
    n := n + 1;
    spent := spent + coalesce((
      select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
        from transactions t
       where t.budget_id = p_budget and t.deleted_at is null
         and t.category_id in (select x.id from categories x where x.id = p_category or x.parent_id = p_category)
         and t.kind in ('expense', 'refund') and t.occurrence_id is null
         and (not p_cash or t.statement_id is null) and not stats_excluded(t.account_id)
         and t.occurred_on between ps and (budget_period(b.period_start_day, ps)).period_end), 0);
  end loop;

  return case when n = 0 then 0 else round(spent / n, 2) end;
end $function$;

create or replace FUNCTION public.projection_statements(p_budget uuid, p_start date, p_end date, p_first boolean)
 RETURNS TABLE(statement_id uuid, amount numeric, settled numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select x.id, case when x.due_date <= p_end then x.rest else least(x.rest, x.paid_until) end - least(x.rest, x.paid_before),
         least(x.rest, x.paid_until) - least(x.rest, x.paid_before)
    from (
      select s.id, s.due_date, pay.paid_until, pay.paid_before,
             greatest(case when s.imported_total is not null then s.imported_total - t.installments - t.recurring
                           else t.purchases + t.carried end, 0) as rest
        from card_statements s
        join v_statement_totals t on t.statement_id = s.id
        cross join lateral (
          select coalesce(sum(p.amount_base) filter (where p.occurred_on <= p_end), 0) as paid_until,
                 coalesce(sum(p.amount_base) filter (where p.occurred_on < p_start), 0) as paid_before
            from transactions p
           where p.statement_id = s.id and p.kind = 'card_payment' and p.deleted_at is null) pay
       where s.budget_id = p_budget and not stats_excluded(s.card_account_id) and (p_first or s.due_date >= p_start)
    ) x
$function$;

create or replace FUNCTION public.projection_loans_paid(p_budget uuid, p_start date, p_end date)
 RETURNS TABLE(name text, due_date date, amount numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select l.name, d.due, round(loan_installment_fx(l.id, d.due) * coalesce(fx_rate(l.currency, budget_base(p_budget)), 1), 2)
    from loans l
    join recurring_items i on i.id = l.recurring_item_id and i.deleted_at is null
    cross join lateral generate_series(0, l.paid_before - 1) k
    cross join lateral (select (l.first_due + make_interval(months => k))::date as m) m
    cross join lateral (select next_business_day(clamp_day(extract(year from m.m)::int, extract(month from m.m)::int,
                                                           extract(day from l.first_due)::int),
                                                 (select b.country from budgets b where b.id = p_budget)) as due) d
   where l.budget_id = p_budget and not stats_excluded(coalesce(i.account_id, find_default_cash_account(p_budget))) and d.due between p_start and p_end
     and not exists (select 1 from recurring_occurrences o where o.item_id = i.id and o.due_date = d.due)
$function$;

create or replace FUNCTION public.budget_projection(p_budget uuid, p_periods integer DEFAULT 6, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(period_start date, period_end date, income numeric, fixed numeric, variable numeric, installments numeric, card_debt numeric, estimated_spending numeric, net numeric, planned_income numeric, planned_expense numeric, possible_net numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
declare b budgets; ps date; pe date; k int; v_default uuid := find_default_cash_account(p_budget);
begin
  select * into b from budgets where id = p_budget;
  ps := (budget_period(b.period_start_day, p_today)).period_start;

  for k in 1..p_periods loop
    pe := (budget_period(b.period_start_day, ps)).period_end;
    period_start := ps; period_end := pe;

    select coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'income'), 0),
           coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'fixed_expense'), 0),
           coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'variable_expense'), 0)
      into income, fixed, variable
      from recurring_occurrences o
      join recurring_items ri on ri.id = o.item_id and ri.deleted_at is null
      left join card_statements s on s.id = o.statement_id
     where o.budget_id = p_budget and o.status <> 'skipped'
       and not stats_excluded(coalesce(s.card_account_id, o.paid_from_account, ri.account_id, v_default))
       and coalesce(s.due_date, o.due_date) between ps and pe;

    -- kredi eklenirken ödenmiş sayılan taksitlerden bu döneme düşenler (tekrar kaydı üretilmez)
    fixed := fixed + coalesce((select sum(x.amount) from projection_loans_paid(p_budget, ps, pe) x), 0);

    -- tek seferlik gelirler: düzenli gelir ödemesi ya da planlı kalemden doğmayan gelir işlemleri
    income := income + coalesce((
      select sum(t.amount_base) from transactions t
       where t.budget_id = p_budget and t.kind = 'income' and t.deleted_at is null and t.occurrence_id is null
         and not stats_excluded(t.account_id) and t.occurred_on between ps and pe
         and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)
         -- vadeli hesaba işleyen faiz harcanabilir nakit değil
         and not exists (select 1 from accounts a where a.id = t.account_id and a.kind = 'savings')), 0);

    select coalesce(sum(i.amount), 0) into installments
      from installments i
     where i.budget_id = p_budget and i.status <> 'cancelled'
       and not stats_excluded((select ip.card_account_id from installment_plans ip where ip.id = i.plan_id))
       and i.due_date between ps and pe;

    -- kart ekstreleri, son ödeme gününe göre: karttaki harcama / iadeler ve elle girilen borç
    -- (bankanın ekstre tutarı ya da devreden tutar). Taksit ve karta bağlı faturalar kendi satırlarında sayılır.
    -- Ödenen ekstre, ödemenin yapıldığı dönemin yükünde kalır. İlk dönemde son ödemesi geçmiş, ödenmemiş olanlar da girer.
    select coalesce(sum(x.amount), 0) into card_debt from projection_statements(p_budget, ps, pe, k = 1) x;

    -- tahmini harcama (nakit / banka; kart harcamaları yukarıda ekstreyle); planlı kalemden doğan işlemler kategori gerçekleşenine katılmaz (aşağıda ayrıca sayılır)
    select coalesce(sum(greatest(
             projection_estimate(p_budget, c.id, ps, p_today),
             case when p_today between ps and pe then coalesce((
               select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                 from transactions t
                where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                  and t.deleted_at is null and t.occurrence_id is null
                  and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                  and not stats_excluded(t.account_id) and t.statement_id is null  -- kart harcaması ekstresinin son ödeme gününde sayılır
                  and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)), 0)
             else 0 end)), 0)
      into estimated_spending
      from categories c
     where c.budget_id = p_budget and c.kind = 'expense' and c.parent_id is null
       and c.include_in_estimate and c.deleted_at is null;

    -- planlı kalemler: gerçekleşenler gerçek tutarla, beklenenler planlı tutarla; "belki"ler net'e girmez
    select coalesce(sum(coalesce(t.amount_base, p.amount)) filter (where p.kind = 'income' and (p.transaction_id is not null or p.certainty = 'expected')), 0),
           coalesce(sum(coalesce(t.amount_base, p.amount)) filter (where p.kind = 'expense' and (p.transaction_id is not null or p.certainty = 'expected')), 0),
           coalesce(sum(case p.kind when 'income' then p.amount else -p.amount end)
                    filter (where p.transaction_id is null and p.certainty = 'possible'), 0)
      into planned_income, planned_expense, possible_net
      from planned_items p
      left join transactions t on t.id = p.transaction_id
     where p.budget_id = p_budget and planned_effective_date(p) between ps and pe
       and not stats_excluded(coalesce(t.account_id, p.account_id, v_default));

    net := income + planned_income - fixed - variable - installments - card_debt - estimated_spending - planned_expense;
    return next;
    ps := pe + 1;
  end loop;
end $function$;

create or replace FUNCTION public.budget_projection_items(p_budget uuid, p_periods integer DEFAULT 6, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(period_start date, part text, title text, detail jsonb, due_date date, amount numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
declare b budgets; ps date; pe date; k int; v_default uuid := find_default_cash_account(p_budget);
begin
  if not is_budget_member(p_budget) then raise exception 'bütçe bulunamadı'; end if;
  select * into b from budgets where id = p_budget;
  ps := (budget_period(b.period_start_day, p_today)).period_start;

  for k in 1..p_periods loop
    pe := (budget_period(b.period_start_day, ps)).period_end;

    -- düzenli gelir / sabit gider / fatura (karta bağlıysa ekstrenin son ödeme günü)
    return query
      select ps, case ri.kind when 'income' then 'income' when 'fixed_expense' then 'fixed' else 'variable' end,
             ri.name,
             jsonb_build_object('card', a.name, 'estimated', o.actual_amount is null and ri.kind = 'variable_expense',
                                'paid', o.status = 'paid')
               || case when exists (select 1 from loans l where l.recurring_item_id = ri.id) then '{"group": "loan"}'::jsonb
                       when ri.is_subscription then '{"group": "subscription"}'::jsonb else '{}'::jsonb end,
             coalesce(s.due_date, o.due_date), coalesce(o.actual_amount, o.expected_amount)
        from recurring_occurrences o
        join recurring_items ri on ri.id = o.item_id and ri.deleted_at is null
        left join card_statements s on s.id = o.statement_id
        left join accounts a on a.id = s.card_account_id
       where o.budget_id = p_budget and o.status <> 'skipped'
       and not stats_excluded(coalesce(s.card_account_id, o.paid_from_account, ri.account_id, v_default))
         and coalesce(s.due_date, o.due_date) between ps and pe;

    -- kredi eklenirken ödenmiş sayılan taksitler
    return query
      select ps, 'fixed', x.name, jsonb_build_object('paid', true, 'group', 'loan'), x.due_date, x.amount
        from projection_loans_paid(p_budget, ps, pe) x;

    -- tek seferlik gelirler
    return query
      select ps, 'income', coalesce(nullif(t.description, ''), c.name, a.name), jsonb_build_object('oneOff', true, 'account', a.name),
             t.occurred_on, t.amount_base
        from transactions t
        join accounts a on a.id = t.account_id
        left join categories c on c.id = t.category_id
       where t.budget_id = p_budget and t.kind = 'income' and t.deleted_at is null and t.occurrence_id is null
         and t.occurred_on between ps and pe
         and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)
         and a.kind <> 'savings' and not a.exclude_from_stats;

    -- taksitler
    return query
      select ps, 'installments', ip.description,
             jsonb_build_object('card', a.name, 'seq', i.seq, 'count', ip.installment_count + coalesce(ip.bonus_installments, 0)),
             i.due_date, i.amount
        from installments i
        join installment_plans ip on ip.id = i.plan_id
        join accounts a on a.id = ip.card_account_id
       where i.budget_id = p_budget and i.status <> 'cancelled' and i.due_date between ps and pe and not a.exclude_from_stats;

    -- kart ekstreleri (harcamalar + elle girilen borç; taksit ve faturalar yukarıda)
    return query
      select ps, 'card_debt', a.name,
             jsonb_build_object('statementDate', s.statement_date, 'purchases', t.purchases,
                                'manual', s.imported_total is not null or s.carried_amount is not null,
                                'paid', x.settled, 'overdue', s.due_date < ps and x.settled < x.amount),
             s.due_date, x.amount
        from projection_statements(p_budget, ps, pe, k = 1) x
        join card_statements s on s.id = x.statement_id
        join v_statement_totals t on t.statement_id = s.id
        join accounts a on a.id = s.card_account_id
       where x.amount > 0;

    -- tahmini harcama, kategori başına (nakit / banka; kart harcamaları ekstrede)
    return query
      select ps, 'estimated_spending', c.name,
             jsonb_build_object('estimate', e.estimate, 'spent', e.spent),
             null::date, greatest(e.estimate, e.spent)
        from categories c
        cross join lateral (select projection_estimate(p_budget, c.id, ps, p_today) as estimate,
               case when p_today between ps and pe then coalesce((
                 select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                   from transactions t
                  where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                    and t.deleted_at is null and t.occurrence_id is null
                    and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                    and not stats_excluded(t.account_id) and t.statement_id is null
                    and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)), 0)
               else 0 end as spent) e
       where c.budget_id = p_budget and c.kind = 'expense' and c.parent_id is null
         and c.include_in_estimate and c.deleted_at is null
         and greatest(e.estimate, e.spent) > 0;

    -- planlı kalemler; "belki"ler ayrı (net'e girmez)
    return query
      select ps,
             case when p.transaction_id is null and p.certainty = 'possible' then 'possible'
                  when p.kind = 'income' then 'planned_income' else 'planned_expense' end,
             p.name, jsonb_build_object('done', p.transaction_id is not null, 'income', p.kind = 'income'),
             planned_effective_date(p), coalesce(t.amount_base, p.amount)
        from planned_items p
        left join transactions t on t.id = p.transaction_id
       where p.budget_id = p_budget and planned_effective_date(p) between ps and pe
         and not stats_excluded(coalesce(t.account_id, p.account_id, v_default));

    ps := pe + 1;
  end loop;
end $function$;

create or replace FUNCTION public.ai_quick_entry_context(p_budget uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_calls int; v_month date := date_trunc('month', current_date)::date;
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if not is_pro() then raise exception 'pro_required'; end if;
  if not coalesce((select ai_quick_entry_enabled from app_config), true) then raise exception 'ai_disabled'; end if;

  insert into ai_usage (user_id, month, calls) values (auth.uid(), v_month, 1)
  on conflict (user_id, month) do update set calls = ai_usage.calls + 1
  returning calls into v_calls;
  if v_calls > ai_monthly_limit() then raise exception 'ai_quota_exceeded'; end if;

  return json_build_object(
    'remaining', ai_monthly_limit() - v_calls,
    'accounts', coalesce((
      select json_agg(json_build_object('id', a.id, 'name', a.name, 'kind', a.kind, 'currency', a.currency,
                                        'is_default', a.id = default_cash_account(p_budget)) order by a.created_at)
        from accounts a
       where a.budget_id = p_budget and a.deleted_at is null and not a.is_archived and a.kind in ('bank', 'cash', 'credit_card')), '[]'),
    'categories', coalesce((
      select json_agg(json_build_object('id', t.id, 'kind', t.kind,
                                        'name', case when t.parent_id is null then t.name
                                                     else (select p.name from categories p where p.id = t.parent_id) || ' › ' || t.name end))
        from category_tree(p_budget) t), '[]'),
    -- Bütçenin kendi alışkanlıkları: son kullanılan açıklama → kategori eşleşmeleri
    'examples', coalesce((
      select json_agg(json_build_object('text', r.description, 'category_id', r.category_id))
        from (select e.description, e.category_id
                from (select distinct on (lower(t.description)) t.description, t.category_id, t.created_at
                        from transactions t
                       where t.budget_id = p_budget and t.deleted_at is null and t.category_id is not null
                         and t.kind in ('expense', 'income') and t.description is not null
                       order by lower(t.description), t.created_at desc) e
               order by e.created_at desc limit 40) r), '[]')
  );
end $function$;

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
   where d.budget_id = p_budget and d.direction = 'borrowed' and v.remaining > 0
  ) q(kind, id, name, detail, amount, due_date, currency)
  left join accounts oa on oa.id = q.id and q.kind = 'account'
  order by q.kind, q.due_date nulls last, coalesce(oa.display_order, oa.sort_order), q.name
$function$;

notify pgrst, 'reload schema';
