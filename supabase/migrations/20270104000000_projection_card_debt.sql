-- Projeksiyon: kart eklenmeden önceki borç (elle girilen ekstre tutarı / devreden tutar) ödeme yüküne eklenir.
-- Dönüş tipine card_debt sütunu eklendiği için fonksiyon yeniden oluşturulur.

drop function if exists budget_projection(uuid, int, date);

create function budget_projection(p_budget uuid, p_periods integer DEFAULT 6, p_today date DEFAULT CURRENT_DATE)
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

    -- kart eklenmeden önceki borç (elle girilen ekstre tutarı ya da devreden tutar), son ödeme gününe göre.
    -- Uygulamaya girilen harcama / taksit / fatura zaten kendi satırlarında sayıldığı için yalnızca aşan kısım;
    -- ekstreye yapılan ödemeler önce bu kısımdan düşülür. İlk dönemde son ödemesi geçmiş, ödenmemiş olanlar da girer.
    select coalesce(sum(greatest(
             case when s.imported_total is not null
                  then greatest(s.imported_total - t.purchases - t.installments - t.recurring, 0)
                  else coalesce(s.carried_amount, 0) end - t.paid, 0)), 0)
      into card_debt
      from card_statements s
      join v_statement_totals t on t.statement_id = s.id
     where s.budget_id = p_budget and (s.imported_total is not null or s.carried_amount is not null)
       and (s.due_date between ps and pe or (k = 1 and s.due_date < ps));

    -- tahmini harcama; planlı kalemden doğan işlemler kategori gerçekleşenine katılmaz (aşağıda ayrıca sayılır)
    select coalesce(sum(greatest(
             category_estimate(p_budget, c.id, ps, p_today),
             case when p_today between ps and pe then coalesce((
               select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                 from transactions t
                where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                  and t.deleted_at is null and t.occurrence_id is null
                  and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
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
end $function$
;

grant execute on function budget_projection(uuid, int, date) to authenticated;

notify pgrst, 'reload schema';
