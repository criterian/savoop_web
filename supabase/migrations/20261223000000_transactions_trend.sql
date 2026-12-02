-- İşlemler ekranı, ikinci adım: zaman içinde gider / gelir ve hesaba göre gider.
-- Filtreler transaction_list / transaction_summary ile aynı (transaction_filter_ids).

-- p_bucket: 'day' | 'week' | 'month'. Boş dilimler de (0) döner ki çubuklar zaman eksenine otursun.
create or replace function transaction_trend(
  p_budget uuid, p_from date, p_to date, p_bucket text default 'day', p_kinds text[] default null,
  p_accounts uuid[] default null, p_categories uuid[] default null, p_search text default null,
  p_min numeric default null, p_max numeric default null, p_member uuid default null
) returns table (bucket date, expense numeric, income numeric)
language sql stable security definer set search_path = public as $$
  with f as (
    select t.occurred_on, t.kind, t.amount_base from transactions t
     where t.id in (select transaction_filter_ids(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories,
                                                  p_search, p_min, p_max, p_member))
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
   order by b.bucket;
$$;

-- Özete hesaba / karta göre gider eklenir (imza aynı)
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
  ), acc as (
    select f.account_id, sum(case when f.kind = 'refund' then -f.amount_base else f.amount_base end) as spent
      from f where f.kind in ('expense', 'refund')
     group by f.account_id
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
       where cat.spent > 0), '[]'),
    'by_account', coalesce((
      select json_agg(json_build_object('account_id', acc.account_id, 'name', a.name, 'kind', a.kind, 'amount', acc.spent)
                      order by acc.spent desc)
        from acc join accounts a on a.id = acc.account_id
       where acc.spent > 0), '[]')
  );
$$;

revoke all on function transaction_trend(uuid, date, date, text, text[], uuid[], uuid[], text, numeric, numeric, uuid) from public, anon;
grant execute on function transaction_trend(uuid, date, date, text, text[], uuid[], uuid[], text, numeric, numeric, uuid) to authenticated;

notify pgrst, 'reload schema';
