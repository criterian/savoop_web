-- Uygulama katmanı için yardımcılar: bütçe oluşturma ve yaklaşan ödemeler

-- Düzeltme: budget_members kuralları kendi tablosunu sorguladığı için sonsuz döngüye giriyordu.
-- Sahiplik kontrolü RLS'i atlayan bir yardımcıya taşındı.
create function is_budget_owner(p_budget uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from budget_members
                 where budget_id = p_budget and user_id = auth.uid() and role = 'owner');
$$;

drop policy members_write on budget_members;
create policy members_write on budget_members for all
  using (is_budget_owner(budget_id)) with check (is_budget_owner(budget_id));

drop policy budgets_delete on budgets;
create policy budgets_delete on budgets for delete using (is_budget_owner(id));

-- İstemci created_by göndermek zorunda kalmasın
alter table budgets alter column created_by set default auth.uid();

-- Yeni bütçe + varsayılan kategoriler. Oturumdaki kullanıcı owner olur (budgets_owner tetikleyicisi).
create function create_budget(p_name text, p_period_start_day int default 1,
                              p_country char(2) default 'TR', p_base_currency char(3) default 'TRY')
returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'oturum gerekli'; end if;
  insert into budgets (name, period_start_day, country, base_currency, created_by)
  values (p_name, p_period_start_day, p_country, p_base_currency, auth.uid())
  returning id into v_id;

  insert into categories (budget_id, kind, name, sort_order)
  select v_id, 'expense', n, o
    from unnest(array['Market', 'Yeme-içme', 'Ulaşım', 'Faturalar', 'Sağlık', 'Giyim', 'Eğlence', 'Diğer'])
         with ordinality as t(n, o);
  insert into categories (budget_id, kind, name, include_in_estimate)
  values (v_id, 'income', 'Maaş', false), (v_id, 'income', 'Diğer gelir', false);
  return v_id;
end $$;

-- Belirli bir tarihten itibaren N gün içindeki ödemeler ve kart kesimleri.
-- Taksitler ve karttan ödenen faturalar kart ekstresinin içinde olduğu için ayrı satır olarak gelmez.
create function upcoming_payments(p_budget uuid, p_from date default current_date, p_days int default 30)
returns table (due_date date, kind text, title text, account_name text, amount numeric,
               original_due_date date, is_estimate boolean)
language sql stable as $$
  select s.due_date, 'card_due', a.name, a.name, t.total, s.original_due_date, s.imported_total is null
    from card_statements s
    join accounts a on a.id = s.card_account_id
    join v_statement_totals t on t.statement_id = s.id
   where s.budget_id = p_budget and s.status <> 'paid'
     and s.due_date between p_from and p_from + p_days and t.total > 0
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
   order by 1, 2
$$;
