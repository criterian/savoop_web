-- İşlemler ekranı: geldi / ödendi işaretli düzenli gelir ve ödemeler de listeye, özete ve grafiğe girer.
-- Yeni istemci p_recurring => true gönderir; göndermeyen eski sürümler yalnızca elle girilen işlemleri görür
-- (düzenli kaydı düzenleyecek ekranları olmadığı için).

drop function transaction_list(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid, int, int);
drop function transaction_summary(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid);
drop function transaction_trend(uuid, date, date, text, text[], uuid[], uuid[], text, numeric, numeric, uuid);
drop function transaction_filter_ids(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid);

-- Filtreye uyan satırlar; üç fonksiyon da buradan okur
create function transaction_rows(p_budget uuid, p_from date, p_to date, p_kinds text[], p_accounts uuid[], p_categories uuid[],
                                 p_search text, p_min numeric, p_max numeric, p_member uuid, p_recurring boolean)
returns table (id uuid, kind txn_kind, occurred_on date, occurred_time time, amount numeric, currency char(3), amount_base numeric,
               counter_amount numeric, description text, category_id uuid, account_id uuid, counter_account_id uuid, created_by uuid,
               refund_of uuid, occurrence_id uuid, created_at timestamptz, recurring_kind recurring_kind)
language sql stable security definer set search_path = public as $$
  with r as (
    select t.id, t.kind, t.occurred_on, t.occurred_time, t.amount, t.currency, t.amount_base, t.counter_amount, t.description,
           t.category_id, t.account_id, t.counter_account_id, t.created_by, t.refund_of, t.occurrence_id, t.created_at,
           null::recurring_kind as recurring_kind
      from transactions t
     where t.budget_id = p_budget and t.deleted_at is null
    union all
    -- gerçekleşen düzenli kayıtlar: ödendi / geldi ya da karttakilerde tutarı girilmiş; hesap ve tutar account_balance ile aynı
    select o.id, case when i.kind = 'income' then 'income' else 'expense' end::txn_kind, coalesce(o.paid_on, o.due_date), null,
           case when i.currency = budget_base(p_budget) then coalesce(o.actual_amount, o.expected_amount) else coalesce(o.actual_fx, i.amount) end,
           i.currency, coalesce(o.actual_amount, o.expected_amount), null, i.name,
           i.category_id, coalesce(o.paid_from_account, i.account_id, find_default_cash_account(p_budget)), null, null, null, o.id, null,
           i.kind
      from recurring_occurrences o
      join recurring_items i on i.id = o.item_id and i.deleted_at is null
     where p_recurring and o.budget_id = p_budget
       and (o.status = 'paid' or (o.status <> 'skipped' and o.statement_id is not null and o.actual_amount is not null))
       and coalesce(o.actual_amount, o.expected_amount) is not null
       and not exists (select 1 from transactions t where t.occurrence_id = o.id and t.deleted_at is null)
  )
  select r.* from r
   where is_budget_member(p_budget)
     and (p_from is null or r.occurred_on >= p_from)
     and (p_to is null or r.occurred_on <= p_to)
     and (coalesce(cardinality(p_kinds), 0) = 0 or r.kind::text = any (p_kinds))
     and (coalesce(cardinality(p_accounts), 0) = 0 or r.account_id = any (p_accounts) or r.counter_account_id = any (p_accounts))
     and (coalesce(cardinality(p_categories), 0) = 0 or r.category_id in (
           select c.id from categories c where c.id = any (p_categories) or c.parent_id = any (p_categories)))
     and (p_min is null or r.amount_base >= p_min)
     and (p_max is null or r.amount_base <= p_max)
     and (p_member is null or r.created_by = p_member)
     and (coalesce(btrim(p_search), '') = '' or r.description ilike '%' || btrim(p_search) || '%')
$$;

-- p_limit üst sınırı 1000: dışa aktarma 1000'erlik sayfalarla okur (eski 200 sınırında ilk sayfadan sonra duruyordu)
create function transaction_list(p_budget uuid, p_from date default null, p_to date default null, p_kinds text[] default null,
                                 p_accounts uuid[] default null, p_categories uuid[] default null, p_search text default null,
                                 p_min numeric default null, p_max numeric default null, p_member uuid default null,
                                 p_limit int default 50, p_offset int default 0, p_recurring boolean default false)
returns table (id uuid, kind txn_kind, occurred_on date, occurred_time time, amount numeric, currency char(3), amount_base numeric,
               counter_amount numeric, description text, category_id uuid, category text, account_id uuid, account text, account_kind account_kind,
               counter_account text, created_by_name text, refund_of uuid, occurrence_id uuid, recurring_kind recurring_kind)
language sql stable security definer set search_path = public as $$
  select t.id, t.kind, t.occurred_on, t.occurred_time, t.amount, t.currency, t.amount_base,
         t.counter_amount, t.description, t.category_id,
         case when c.parent_id is null then c.name else p.name || ' › ' || c.name end,
         t.account_id, a.name, a.kind, ca.name,
         coalesce(nullif(pr.display_name, ''), split_part(u.email, '@', 1)),
         t.refund_of, t.occurrence_id, t.recurring_kind
    from transaction_rows(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories, p_search, p_min, p_max, p_member, p_recurring) t
    left join accounts a on a.id = t.account_id
    left join accounts ca on ca.id = t.counter_account_id
    left join categories c on c.id = t.category_id
    left join categories p on p.id = c.parent_id
    left join auth.users u on u.id = t.created_by
    left join profiles pr on pr.id = t.created_by
   order by t.occurred_on desc, t.occurred_time desc nulls last, t.created_at desc nulls last, t.id
   limit least(greatest(p_limit, 1), 1000) offset greatest(p_offset, 0)
$$;

create function transaction_summary(p_budget uuid, p_from date default null, p_to date default null, p_kinds text[] default null,
                                    p_accounts uuid[] default null, p_categories uuid[] default null, p_search text default null,
                                    p_min numeric default null, p_max numeric default null, p_member uuid default null,
                                    p_recurring boolean default false)
returns json language sql stable security definer set search_path = public as $$
  with f as (
    select t.*, coalesce(c.parent_id, c.id) as top_id
      from transaction_rows(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories, p_search, p_min, p_max, p_member, p_recurring) t
      left join categories c on c.id = t.category_id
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
  )
$$;

create function transaction_trend(p_budget uuid, p_from date, p_to date, p_bucket text default 'day', p_kinds text[] default null,
                                  p_accounts uuid[] default null, p_categories uuid[] default null, p_search text default null,
                                  p_min numeric default null, p_max numeric default null, p_member uuid default null,
                                  p_recurring boolean default false)
returns table (bucket date, expense numeric, income numeric)
language sql stable security definer set search_path = public as $$
  with f as (
    select t.occurred_on, t.kind, t.amount_base
      from transaction_rows(p_budget, p_from, p_to, p_kinds, p_accounts, p_categories, p_search, p_min, p_max, p_member, p_recurring) t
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
$$;

revoke all on function transaction_rows(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid, boolean) from public, anon, authenticated;
revoke all on function transaction_list(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid, int, int, boolean) from public, anon;
revoke all on function transaction_summary(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid, boolean) from public, anon;
revoke all on function transaction_trend(uuid, date, date, text, text[], uuid[], uuid[], text, numeric, numeric, uuid, boolean) from public, anon;
grant execute on function transaction_list(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid, int, int, boolean) to authenticated;
grant execute on function transaction_summary(uuid, date, date, text[], uuid[], uuid[], text, numeric, numeric, uuid, boolean) to authenticated;
grant execute on function transaction_trend(uuid, date, date, text, text[], uuid[], uuid[], text, numeric, numeric, uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
