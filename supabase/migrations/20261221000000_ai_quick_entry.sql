-- Pro: yapay zekâyla hızlı giriş ve otomatik kategori
-- * is_pro(): etkin Pro üyelik
-- * ai_quick_entry_context(): Edge Function'ın tek sorgusu. Yetki, Pro ve aylık kotayı denetler,
--   modele verilecek hesap / kart / kategori listesini ve bütçenin geçmiş örneklerini döner.
-- * suggest_category(): geçmiş harcamalara bakarak kategori önerir (modelsiz, anında)

create table ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  month   date not null,               -- ayın ilk günü
  calls   int  not null default 0,
  primary key (user_id, month)
);
alter table ai_usage enable row level security;
create policy own_ai_usage on ai_usage for select using (user_id = auth.uid());

-- Pro aylık hızlı giriş hakkı
create or replace function ai_monthly_limit() returns int language sql immutable as $$ select 300 $$;

create or replace function is_pro(p_user uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from subscriptions s
                  where s.user_id = p_user and s.tier = 'pro'
                    and s.status in ('active', 'trialing')
                    and (s.current_period_end is null or s.current_period_end > now()));
$$;

create or replace function ai_quick_entry_context(p_budget uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare v_calls int; v_month date := date_trunc('month', current_date)::date;
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if not is_pro() then raise exception 'pro_required'; end if;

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
       where a.budget_id = p_budget and a.deleted_at is null and a.kind in ('bank', 'cash', 'credit_card')), '[]'),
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
end $$;

-- Açıklamaya göre en sık kullanılan kategori (ör. "Migros" → Market). Pro değilse null.
create or replace function suggest_category(p_budget uuid, p_text text, p_kind category_kind default 'expense')
returns uuid
language sql stable security definer set search_path = public as $$
  select t.category_id
    from transactions t
    join categories c on c.id = t.category_id and c.deleted_at is null and c.kind = p_kind
   where is_pro() and is_budget_member(p_budget)
     and length(btrim(coalesce(p_text, ''))) >= 2
     and t.budget_id = p_budget and t.deleted_at is null and t.description is not null
     and (lower(t.description) = lower(btrim(p_text))
          or lower(t.description) like '%' || lower(btrim(p_text)) || '%'
          or lower(btrim(p_text)) like '%' || lower(t.description) || '%')
   group by t.category_id
   order by bool_or(lower(t.description) = lower(btrim(p_text))) desc, count(*) desc, max(t.created_at) desc
   limit 1;
$$;

revoke all on function ai_quick_entry_context(uuid) from public, anon;
revoke all on function suggest_category(uuid, text, category_kind) from public, anon;
revoke all on function is_pro(uuid) from public, anon;
grant execute on function ai_quick_entry_context(uuid) to authenticated;
grant execute on function suggest_category(uuid, text, category_kind) to authenticated;
grant execute on function is_pro(uuid) to authenticated;

notify pgrst, 'reload schema';
