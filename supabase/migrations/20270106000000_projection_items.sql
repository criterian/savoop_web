-- Projeksiyon dönem detayı: budget_projection'daki her toplamın kalem kalem dökümü.
-- Kurallar budget_projection ile aynıdır; bir dönemin kalemlerinin toplamı o dönemin sütunlarına eşittir.
-- part: income · fixed · variable · installments · card_debt · estimated_spending · planned_income · planned_expense · possible
-- detail: kalemin ek bilgisi (kart adı, kesim tarihi, taksit sırası …); istemci kendi diline göre biçimler.

create or replace function budget_projection_items(p_budget uuid, p_periods int default 6, p_today date default current_date)
returns table (period_start date, part text, title text, detail jsonb, due_date date, amount numeric)
language plpgsql stable as $$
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
                                'paid', t.paid, 'overdue', s.due_date < ps),
             s.due_date, x.amount
        from card_statements s
        join v_statement_totals t on t.statement_id = s.id
        join accounts a on a.id = s.card_account_id
        cross join lateral (select greatest(
                 case when s.imported_total is not null
                      then greatest(s.imported_total - t.installments - t.recurring, 0)
                      else t.purchases + coalesce(s.carried_amount, 0) end - t.paid, 0) as amount) x
       where s.budget_id = p_budget and x.amount > 0
         and (s.due_date between ps and pe or (k = 1 and s.due_date < ps));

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
end $$;

revoke execute on function budget_projection_items(uuid, int, date) from public, anon;
grant execute on function budget_projection_items(uuid, int, date) to authenticated;

notify pgrst, 'reload schema';
