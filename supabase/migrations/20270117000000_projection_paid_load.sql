-- Ödeme yükü: dönem içinde ödenmiş olanlar da yükte kalır. Gelirde yatan maaş tam sayılırken ödenen kart ekstresi
-- ve kredi eklenirken ödenmiş sayılan taksit yükten düşüyordu; net kalan olduğundan yüksek çıkıyordu.

-- Bir dönemde kart ekstrelerine giden tutar (taksit ve karta bağlı faturalar hariç; onlar kendi satırlarında).
-- Son ödemesi dönemde olan ekstre tam sayılır; önceki dönemlerde ödenen kısım düşülür. Vadesi sonraki döneme
-- düşen ekstreye bu dönemde yapılan ödeme bu dönemde sayılır, sonraki dönemden düşer.
create function projection_statements(p_budget uuid, p_start date, p_end date, p_first boolean)
returns table (statement_id uuid, amount numeric, settled numeric)
language sql stable set search_path = public as $$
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
       where s.budget_id = p_budget and (p_first or s.due_date >= p_start)
    ) x
$$;

-- Kredi eklenirken vadesi geçtiği için ödenmiş sayılan taksitlerden dönemdekiler
create function projection_loans_paid(p_budget uuid, p_start date, p_end date)
returns table (name text, due_date date, amount numeric)
language sql stable set search_path = public as $$
  select l.name, d.due, round(loan_installment_fx(l.id, d.due) * coalesce(fx_rate(l.currency, budget_base(p_budget)), 1), 2)
    from loans l
    join recurring_items i on i.id = l.recurring_item_id and i.deleted_at is null
    cross join lateral generate_series(0, l.paid_before - 1) k
    cross join lateral (select (l.first_due + make_interval(months => k))::date as m) m
    cross join lateral (select next_business_day(clamp_day(extract(year from m.m)::int, extract(month from m.m)::int,
                                                           extract(day from l.first_due)::int),
                                                 (select b.country from budgets b where b.id = p_budget)) as due) d
   where l.budget_id = p_budget and d.due between p_start and p_end
     and not exists (select 1 from recurring_occurrences o where o.item_id = i.id and o.due_date = d.due)
$$;

revoke all on function projection_statements(uuid, date, date, boolean) from public, anon;
revoke all on function projection_loans_paid(uuid, date, date) from public, anon;
grant execute on function projection_statements(uuid, date, date, boolean) to authenticated, service_role;
grant execute on function projection_loans_paid(uuid, date, date) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.budget_projection(p_budget uuid, p_periods integer DEFAULT 6, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(period_start date, period_end date, income numeric, fixed numeric, variable numeric, installments numeric, card_debt numeric, estimated_spending numeric, net numeric, planned_income numeric, planned_expense numeric, possible_net numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
declare b budgets; ps date; pe date; k int;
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
       and coalesce(s.due_date, o.due_date) between ps and pe;

    -- kredi eklenirken ödenmiş sayılan taksitlerden bu döneme düşenler (tekrar kaydı üretilmez)
    fixed := fixed + coalesce((select sum(x.amount) from projection_loans_paid(p_budget, ps, pe) x), 0);

    -- tek seferlik gelirler: düzenli gelir ödemesi ya da planlı kalemden doğmayan gelir işlemleri
    income := income + coalesce((
      select sum(t.amount_base) from transactions t
       where t.budget_id = p_budget and t.kind = 'income' and t.deleted_at is null and t.occurrence_id is null
         and t.occurred_on between ps and pe
         and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)
         -- vadeli hesaba işleyen faiz harcanabilir nakit değil
         and not exists (select 1 from accounts a where a.id = t.account_id and a.kind = 'savings')), 0);

    select coalesce(sum(i.amount), 0) into installments
      from installments i
     where i.budget_id = p_budget and i.status <> 'cancelled'
       and i.due_date between ps and pe;

    -- kart ekstreleri, son ödeme gününe göre: karttaki harcama / iadeler ve elle girilen borç
    -- (bankanın ekstre tutarı ya da devreden tutar). Taksit ve karta bağlı faturalar kendi satırlarında sayılır.
    -- Ödenen ekstre, ödemenin yapıldığı dönemin yükünde kalır. İlk dönemde son ödemesi geçmiş, ödenmemiş olanlar da girer.
    select coalesce(sum(x.amount), 0) into card_debt from projection_statements(p_budget, ps, pe, k = 1) x;

    -- tahmini harcama (nakit / banka; kart harcamaları yukarıda ekstreyle); planlı kalemden doğan işlemler kategori gerçekleşenine katılmaz (aşağıda ayrıca sayılır)
    select coalesce(sum(greatest(
             category_estimate(p_budget, c.id, ps, p_today),
             case when p_today between ps and pe then coalesce((
               select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                 from transactions t
                where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                  and t.deleted_at is null and t.occurrence_id is null
                  and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                  and t.statement_id is null  -- kart harcaması ekstresinin son ödeme gününde sayılır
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
     where p.budget_id = p_budget and planned_effective_date(p) between ps and pe;

    net := income + planned_income - fixed - variable - installments - card_debt - estimated_spending - planned_expense;
    return next;
    ps := pe + 1;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.budget_projection_items(p_budget uuid, p_periods integer DEFAULT 6, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(period_start date, part text, title text, detail jsonb, due_date date, amount numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
declare b budgets; ps date; pe date; k int;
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
                                'paid', o.status = 'paid'),
             coalesce(s.due_date, o.due_date), coalesce(o.actual_amount, o.expected_amount)
        from recurring_occurrences o
        join recurring_items ri on ri.id = o.item_id and ri.deleted_at is null
        left join card_statements s on s.id = o.statement_id
        left join accounts a on a.id = s.card_account_id
       where o.budget_id = p_budget and o.status <> 'skipped'
         and coalesce(s.due_date, o.due_date) between ps and pe;

    -- kredi eklenirken ödenmiş sayılan taksitler
    return query
      select ps, 'fixed', x.name, jsonb_build_object('paid', true), x.due_date, x.amount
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
         and a.kind <> 'savings';

    -- taksitler
    return query
      select ps, 'installments', ip.description,
             jsonb_build_object('card', a.name, 'seq', i.seq, 'count', ip.installment_count + coalesce(ip.bonus_installments, 0)),
             i.due_date, i.amount
        from installments i
        join installment_plans ip on ip.id = i.plan_id
        join accounts a on a.id = ip.card_account_id
       where i.budget_id = p_budget and i.status <> 'cancelled' and i.due_date between ps and pe;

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
        cross join lateral (select category_estimate(p_budget, c.id, ps, p_today) as estimate,
               case when p_today between ps and pe then coalesce((
                 select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                   from transactions t
                  where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                    and t.deleted_at is null and t.occurrence_id is null
                    and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                    and t.statement_id is null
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
       where p.budget_id = p_budget and planned_effective_date(p) between ps and pe;

    ps := pe + 1;
  end loop;
end $function$;

notify pgrst, 'reload schema';
