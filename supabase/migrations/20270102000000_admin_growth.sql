-- Admin paneli, aşama 4: toplu bildirim ve kullanım analizi.
--
-- Toplu bildirim
-- * Hedef: dil, plan (Pro / ücretsiz) ve platform. Dil, cihazın kayıtlı dilidir (yoksa hesabın dili).
-- * Metin dil başına girilir ({"tr": "...", "en": "..."}); her cihaza kendi dili, yoksa İngilizce, o da yoksa
--   Türkçe gider.
-- * Önce deneme: deneme gönderimi yalnızca yöneticinin kendi cihazlarına gider. Gerçek gönderim için aynı
--   metinle son 1 saat içinde deneme yapılmış olmalı; çift tıklamaya karşı 5 dakikada en fazla bir gerçek gönderim.
-- * Her gönderim push_campaigns'e ve admin_actions'a yazılır; Expo'nun yanıtları ~6 saat okunabilir.
--
-- Kullanım analizi
-- * Etkinlik: Supabase Auth kayıtları (giriş, oturum yenileme; uygulama açıkken oturum saatte bir yenilenir)
--   ve kullanıcının oluşturduğu işlemler. Gün bazında, kişi başına "o gün aktif miydi" olarak sayılır.
-- * Hiçbir tutar ya da işlem içeriği dönmez; yalnızca sayılar.

create table push_campaigns (
  id          uuid primary key default gen_random_uuid(),
  title       jsonb not null,
  body        jsonb not null,
  filters     jsonb not null,
  test        boolean not null,
  users       int not null,
  tokens      int not null,
  request_ids bigint[] not null default '{}',
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index push_campaigns_created on push_campaigns (created_at desc);
alter table push_campaigns enable row level security;   -- politika yok: yalnızca admin_* fonksiyonları

-- Hedef kitle: cihaz başına etkin dil ile birlikte
create function push_audience(p_languages text[], p_plan text, p_platforms text[])
returns table (user_id uuid, token text, platform text, language text)
language sql stable security definer set search_path = public as $$
  select t.user_id, t.token, t.platform, coalesce(t.language, p.language, 'tr') as language
    from push_tokens t
    left join profiles p on p.id = t.user_id
    join auth.users u on u.id = t.user_id and u.deleted_at is null
   where (p_platforms is null or cardinality(p_platforms) = 0 or t.platform = any (p_platforms))
     and (p_languages is null or cardinality(p_languages) = 0 or coalesce(t.language, p.language, 'tr') = any (p_languages))
     and (coalesce(p_plan, 'all') = 'all'
          or (p_plan = 'pro' and is_pro(t.user_id))
          or (p_plan = 'free' and not is_pro(t.user_id)))
$$;
revoke all on function push_audience(text[], text, text[]) from public, anon, authenticated;

create function localized_text(p jsonb, p_lang text) returns text
language sql immutable as $$
  select coalesce(p ->> p_lang, p ->> 'en', p ->> 'tr', (select value from jsonb_each_text(p) limit 1))
$$;

-- Hedef kitlenin büyüklüğü (gönderim ekranında önizleme)
create function admin_push_audience(p_languages text[], p_plan text, p_platforms text[]) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return (
    select json_build_object(
      'users', count(distinct a.user_id),
      'tokens', count(*),
      'by_language', (select coalesce(json_object_agg(l, n), '{}') from (
          select language l, count(*) n from push_audience(p_languages, p_plan, p_platforms) group by 1) x)
    )
    from push_audience(p_languages, p_plan, p_platforms) a
  );
end $$;

create function admin_send_push(p_title jsonb, p_body jsonb, p_languages text[], p_plan text, p_platforms text[],
                                p_test boolean) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_title jsonb; v_body jsonb; v_filters jsonb; v_from int := 0; v_total int; v_users int;
  v_batch jsonb; v_req bigint; v_reqs bigint[] := '{}'; v_id uuid;
begin
  perform require_admin('owner');
  if coalesce(p_plan, 'all') not in ('all', 'pro', 'free') then raise exception 'invalid_filter'; end if;
  if p_platforms is not null and not (p_platforms <@ array['ios', 'android']) then raise exception 'invalid_filter'; end if;

  select coalesce(jsonb_object_agg(key, btrim(value)), '{}') into v_title
    from jsonb_each_text(coalesce(p_title, '{}')) where nullif(btrim(value), '') is not null;
  select coalesce(jsonb_object_agg(key, btrim(value)), '{}') into v_body
    from jsonb_each_text(coalesce(p_body, '{}')) where nullif(btrim(value), '') is not null;
  if v_title = '{}' or v_body = '{}' then raise exception 'title_required'; end if;
  if exists (select 1 from jsonb_each_text(v_title) where char_length(value) > 80)
     or exists (select 1 from jsonb_each_text(v_body) where char_length(value) > 300) then
    raise exception 'too_long';
  end if;
  v_filters := jsonb_build_object('languages', coalesce(to_jsonb(p_languages), '[]'), 'plan', coalesce(p_plan, 'all'),
                                  'platforms', coalesce(to_jsonb(p_platforms), '[]'));

  if not p_test then
    if not exists (select 1 from push_campaigns c
                    where c.test and c.created_by = auth.uid() and c.title = v_title and c.body = v_body
                      and c.created_at > now() - interval '1 hour') then
      raise exception 'test_required';
    end if;
    if exists (select 1 from push_campaigns c where not c.test and c.created_at > now() - interval '5 minutes') then
      raise exception 'push_too_soon';
    end if;
  end if;

  drop table if exists _push;
  create temp table _push on commit drop as
    select row_number() over (order by a.user_id, a.token) as rn, a.*
      from push_audience(case when p_test then null else p_languages end, case when p_test then 'all' else p_plan end,
                         case when p_test then null else p_platforms end) a
     where not p_test or a.user_id = auth.uid();
  select count(*), count(distinct user_id) into v_total, v_users from _push;
  if v_total = 0 and p_test then raise exception 'no_test_device'; end if;
  if v_total = 0 then raise exception 'no_audience'; end if;

  while v_from < v_total loop
    select jsonb_agg(jsonb_build_object('to', token, 'title', localized_text(v_title, language),
                                        'body', localized_text(v_body, language), 'sound', 'default',
                                        'data', jsonb_build_object('kind', 'announcement')) order by rn)
      into v_batch from _push where rn > v_from and rn <= v_from + 100;
    select net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := v_batch,
                         headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb)
      into v_req;
    v_reqs := v_reqs || v_req;
    v_from := v_from + 100;
  end loop;

  insert into push_campaigns (title, body, filters, test, users, tokens, request_ids, created_by)
  values (v_title, v_body, v_filters, p_test, v_users, v_total, v_reqs, auth.uid())
  returning id into v_id;
  perform admin_log(case when p_test then 'push.test' else 'push.send' end, null, null,
                    jsonb_build_object('campaign', v_id, 'title', v_title, 'filters', v_filters,
                                       'users', v_users, 'tokens', v_total), null);
  return json_build_object('id', v_id, 'users', v_users, 'tokens', v_total);
end $$;

-- Son gönderimler; Expo yanıtı hâlâ duruyorsa başarılı / hatalı cihaz sayısı
create function admin_push_campaigns(p_limit int default 30) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return coalesce((
    select json_agg(x order by x.created_at desc) from (
      select c.id, c.title, c.body, c.filters, c.test, c.users, c.tokens, c.created_at,
             (select email from auth.users where id = c.created_by) as admin_email,
             t.answered, t.ok, t.errors
        from push_campaigns c
        left join lateral (
          select count(*) filter (where r.id is not null) as answered,
                 (select count(*) from net._http_response r2
                    cross join lateral jsonb_array_elements(r2.content::jsonb -> 'data') e
                   where r2.id = any (c.request_ids) and pg_input_is_valid(r2.content, 'jsonb')
                     and jsonb_typeof(r2.content::jsonb -> 'data') = 'array' and e ->> 'status' = 'ok') as ok,
                 (select count(*) from net._http_response r2
                    cross join lateral jsonb_array_elements(r2.content::jsonb -> 'data') e
                   where r2.id = any (c.request_ids) and pg_input_is_valid(r2.content, 'jsonb')
                     and jsonb_typeof(r2.content::jsonb -> 'data') = 'array' and e ->> 'status' = 'error') as errors
            from unnest(c.request_ids) q(id) left join net._http_response r on r.id = q.id
        ) t on true
       order by c.created_at desc
       limit least(greatest(p_limit, 1), 100)
    ) x), '[]');
end $$;

-- ---------------------------------------------------------------------
-- Kullanım analizi
-- ---------------------------------------------------------------------
-- Kullanıcı başına aktif günler (Auth kayıtları + oluşturulan işlemler)
create function user_activity_days(p_since date)
returns table (user_id uuid, day date)
language sql stable security definer set search_path = public as $$
  select distinct (e.payload ->> 'actor_id')::uuid, (e.created_at at time zone 'Europe/Istanbul')::date
    from auth.audit_log_entries e
   where e.created_at >= p_since
     and e.payload ->> 'action' in ('login', 'token_refreshed', 'user_signedup')
     and (e.payload ->> 'actor_id') ~ '^[0-9a-f-]{36}$'
  union
  select distinct t.created_by, (t.created_at at time zone 'Europe/Istanbul')::date
    from transactions t
   where t.created_at >= p_since and t.created_by is not null
$$;
revoke all on function user_activity_days(date) from public, anon, authenticated;

create function admin_analytics() returns json
language plpgsql stable security definer set search_path = public as $$
declare v json; v_today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  perform require_admin();
  with
  users as (
    select u.id, (u.created_at at time zone 'Europe/Istanbul')::date as signup_day, u.email_confirmed_at
      from auth.users u where u.deleted_at is null
  ),
  act as (select a.* from user_activity_days(v_today - 120) a join users u on u.id = a.user_id),
  -- Kayıt haftası grupları (son 8 hafta); hafta N: kayıttan sonraki N. 7 günlük dilim
  cohorts as (
    select date_trunc('week', u.signup_day)::date as week, u.id, u.signup_day from users u
     where u.signup_day >= date_trunc('week', v_today)::date - 7 * 7
  ),
  retention as (
    select cw.week,
           (select count(*) from cohorts c where c.week = cw.week) as size,
           (select json_agg(json_build_object(
                     'n', n,
                     'active', (select count(distinct a.user_id) from act a join cohorts c on c.id = a.user_id
                                 where c.week = cw.week and a.day >= c.signup_day + 7 * n and a.day < c.signup_day + 7 * (n + 1)),
                     -- grubun son kaydolanı için bu hafta bitti mi
                     'complete', cw.week + 6 + 7 * (n + 1) <= v_today) order by n)
              from generate_series(0, 7) n) as weeks
      from (select distinct week from cohorts) cw
  ),
  funnel as (
    select
      (select count(*) from users) as signed_up,
      (select count(*) from users where email_confirmed_at is not null) as confirmed,
      (select count(distinct m.user_id) from budget_members m join users u on u.id = m.user_id) as has_budget,
      (select count(distinct t.created_by) from transactions t join users u on u.id = t.created_by where t.deleted_at is null) as first_tx,
      (select count(*) from (select t.created_by from transactions t join users u on u.id = t.created_by
                              where t.deleted_at is null group by 1 having count(*) >= 10) x) as ten_tx,
      (select count(distinct a.user_id) from act a where a.day > v_today - 7) as active_7d
  )
  select json_build_object(
    'today', v_today,
    'funnel', (select row_to_json(funnel) from funnel),
    'dau', (select json_agg(json_build_object('day', d::date,
              'users', (select count(distinct a.user_id) from act a where a.day = d::date)) order by d)
              from generate_series(v_today - 29, v_today, interval '1 day') d),
    'wau', (select count(distinct user_id) from act where day > v_today - 7),
    'mau', (select count(distinct user_id) from act where day > v_today - 30),
    'retention', (select coalesce(json_agg(json_build_object('week', r.week, 'size', r.size, 'weeks', r.weeks)
                                           order by r.week desc), '[]') from retention r)
  ) into v;
  return v;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_push_audience(text[], text, text[])',
    'admin_send_push(jsonb, jsonb, text[], text, text[], boolean)',
    'admin_push_campaigns(int)', 'admin_analytics()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
