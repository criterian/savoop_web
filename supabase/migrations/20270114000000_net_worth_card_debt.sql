-- Net varlıkta kart borcu: henüz kesilmemiş ekstreye elle girilen (devreden) borç sayılmıyordu.
-- Artık kalan limitle aynı kaynaktan (card_debts) okunur: kesilmiş ekstrelerin ödenmeyen kısmı, açık ekstrelerdeki
-- harcama, taksit ve devreden borç, günü gelmiş düzenli ödemeler. Gelecek düzenli ödemeler sayılmaz.

create or replace function net_worth_parts(p_budget uuid, p_today date default current_date)
returns table (part text, amount numeric)
language sql stable as $$
  select 'liquid', coalesce(sum(to_base(account_balance(a.id, p_today), a.currency, p_budget)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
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
  select 'cards', -coalesce(sum(d.debt), 0) from card_debts(p_budget, p_today) d
  union all
  select 'payables', -coalesce(sum(to_base(v.remaining, d.currency, p_budget)), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed'
$$;
