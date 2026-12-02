-- İşlemler ekranı: bütün hesap hareketleri tek listede, filtreli; aynı filtreyle özet.
-- Filtreler (hepsi isteğe bağlı): tarih aralığı, tür, hesap / kart (transferde iki taraf da sayılır),
-- kategori (ana kategori seçilince alt kategorileri de kapsar), tutar aralığı (TL karşılığı), not araması, kişi.
-- Toplamlar TL karşılığıyla; transfer ve kart ödemesi iç hareket olduğu için gider / gelire katılmaz.

create or replace function transaction_filter_ids(
  p_budget uuid, p_from date, p_to date, p_kinds text[], p_accounts uuid[], p_categories uuid[],
  p_search text, p_min numeric, p_max numeric, p_member uuid
) returns setof uuid
language sql stable security definer set search_path = public as $$
  select t.id
    from transactions t
   where is_budget_member(p_budget)
     and t.budget_id = p_budget and t.deleted_at is null
     and (p_from is null or t.occurred_on >= p_from)
     and (p_to is null or t.occurred_on <= p_to)
     and (coalesce(cardinality(p_kinds), 0) = 0 or t.kind::text = any (p_kinds))
     and (coalesce(cardinality(p_accounts), 0) = 0 or t.account_id = any (p_accounts) or t.counter_account_id = any (p_accounts))
     and (coalesce(cardinality(p_categories), 0) = 0 or t.category_id in (
           select c.id from categories c where c.id = any (p_categories) or c.parent_id = any (p_categories)))
     and (p_min is null or t.amount_base >= p_min)
     and (p_max is null or t.amount_base <= p_max)
     and (p_member is null or t.created_by = p_member)
     and (coalesce(btrim(p_search), '') = '' or t.description ilike '%' || btrim(p_search) || '%');
$$;

create or replace function transaction_list(
  p_budget uuid, p_from date default null, p_to date default null, p_kinds text[] default null,
  p_accounts uuid[] default null, p_categories uuid[] default null, p_search text default null,
  p_min numeric default null, p_max numeric default null, p_member uuid default null,
  p_limit int default 50, p_offset int default 0
) returns table (
  id uuid, kind txn_kind, occurred_on date, occurred_time time, amount numeric, currency char(3), amount_base numeric,
  counter_amount numeric, description text, category_id uuid, category text,
  account_id uuid, account text, account_kind account_kind, counter_account text,
  created_by_name text, refund_of uuid, occurrence_id uuid
)
language sql stable security definer set search_path = public as $$
  select t.id, t.kind, t.occurred_on, t.occurred_time, t.amount, t.currency, t.amount_base,
         t.counter_amount, t.description, t.category_id,
         case when c.parent_id is null then c.name else p.name || ' › ' || c.name end,
         t.account_id, a.name, a.kind, ca.name,
         coalesce(nullif(pr.display_name, ''), split_part(u.email, '@', 1)),
         t.refund_of, t.occurrence_id
    from transactions t
    join accounts a on a.id = t.account_id
    left join accounts ca on ca.id = t.counter_account_id
    left join categories c on c.id = t.category_id
    left join categories p on p.id = c.parent_id
    left join auth.users u on u.id = t.created_by
    left join profiles pr on pr.id = t.created_by
   where t.id in (select transaction_filter_ids(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories,
                                                p_search, p_min, p_max, p_member))
   order by t.occurred_on desc, t.occurred_time desc nulls last, t.created_at desc
   limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
$$;

create or replace function transaction_summary(
  p_budget uuid, p_from date default null, p_to date default null, p_kinds text[] default null,
  p_accounts uuid[] default null, p_categories uuid[] default null, p_search text default null,
  p_min numeric default null, p_max numeric default null, p_member uuid default null
) returns json
language sql stable security definer set search_path = public as $$
  with f as (
    select t.*, coalesce(c.parent_id, c.id) as top_id
      from transactions t
      left join categories c on c.id = t.category_id
     where t.id in (select transaction_filter_ids(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories,
                                                  p_search, p_min, p_max, p_member))
  ), cat as (
    select f.top_id, sum(case when f.kind = 'refund' then -f.amount_base else f.amount_base end) as spent
      from f where f.kind in ('expense', 'refund')
     group by f.top_id
  )
  select json_build_object(
    'count', (select count(*) from f),
    'expense', coalesce((select sum(case when kind = 'refund' then -amount_base else amount_base end)
                           from f where kind in ('expense', 'refund')), 0),
    'income', coalesce((select sum(amount_base) from f where kind = 'income'), 0),
    'transfers', coalesce((select sum(amount_base) from f where kind in ('transfer', 'card_payment')), 0),
    'by_category', coalesce((
      select json_agg(json_build_object('category_id', cat.top_id, 'name', coalesce(c.name, 'Kategorisiz'), 'amount', cat.spent)
                      order by cat.spent desc)
        from cat left join categories c on c.id = cat.top_id
       where cat.spent > 0), '[]')
  );
$$;

revoke all on function transaction_filter_ids(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid) from public, anon, authenticated;
revoke all on function transaction_list(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid, int, int) from public, anon;
revoke all on function transaction_summary(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid) from public, anon;
grant execute on function transaction_list(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid, int, int) to authenticated;
grant execute on function transaction_summary(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid) to authenticated;

notify pgrst, 'reload schema';
