-- Admin paneli (admin.savoop.com): yöneticiler ve rolleri, değiştirilemez işlem kaydı, uygulama içi geri bildirim.
--
-- Erişim modeli: admin paneli servis anahtarı kullanmaz. Her şey aşağıdaki admin_* fonksiyonlarından geçer;
-- her fonksiyon require_admin() ile yöneticiyi, rolünü ve iki adımlı doğrulamayı (JWT'de aal2) denetler.
-- Değişiklik yapan her fonksiyon admin_actions'a kendisi yazar: panelden kayıt dışı değişiklik yapılamaz.
--
-- Gizlilik: yöneticiler hesap bilgilerini ve toplamları görür; kullanıcıların işlemleri, tutarları,
-- hesapları ve kartları hiçbir admin fonksiyonundan dönmez.

-- Sıra önemli: owner > support (karşılaştırmada kullanılır)
create type admin_role as enum ('support', 'owner');

create table admin_users (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  role       admin_role not null default 'support',
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
alter table admin_users enable row level security;   -- politika yok: yalnızca fonksiyonlar erişir

-- Yalnızca eklenir; güncelleme ve silme yok. Kullanıcı silinse de kayıt kalır (yabancı anahtar yok).
create table admin_actions (
  id           bigint generated always as identity primary key,
  admin_id     uuid,
  admin_email  text,
  action       text not null,
  target_user  uuid,
  target_email text,
  before       jsonb,
  after        jsonb,
  note         text,
  created_at   timestamptz not null default now()
);
create index admin_actions_created on admin_actions (created_at desc);
create index admin_actions_target on admin_actions (target_user, created_at desc);
alter table admin_actions enable row level security;
revoke update, delete, truncate on admin_actions from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Geri bildirim: kullanıcı uygulamadan gönderir, yönetici panelde okur.
-- ---------------------------------------------------------------------
create type feedback_kind as enum ('bug', 'idea', 'other');

create table feedback (
  id          uuid primary key default gen_random_uuid(),
  -- Hesap silinince geri bildirim kalır ama kimseyle ilişkilendirilmez
  user_id     uuid references auth.users (id) on delete set null default auth.uid(),
  kind        feedback_kind not null default 'other',
  message     text not null check (char_length(btrim(message)) between 3 and 4000),
  platform    text check (platform in ('ios', 'android', 'web')),
  app_version text check (char_length(app_version) <= 40),
  os_version  text check (char_length(os_version) <= 40),
  device      text check (char_length(device) <= 80),
  locale      text check (char_length(locale) <= 20),
  status      text not null default 'new' check (status in ('new', 'in_progress', 'done', 'wont_fix')),
  admin_note  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index feedback_created on feedback (created_at desc);
create index feedback_user on feedback (user_id, created_at desc);
create trigger feedback_updated before update on feedback for each row execute function set_updated_at();
alter table feedback enable row level security;
create policy feedback_insert_own on feedback for insert to authenticated
  with check (user_id = auth.uid() and status = 'new' and admin_note is null);
create policy feedback_select_own on feedback for select to authenticated using (user_id = auth.uid());

-- Kötüye kullanıma karşı: kullanıcı başına günde en fazla 20 geri bildirim
create function feedback_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from feedback where user_id = new.user_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'feedback_rate_limited';
  end if;
  return new;
end $$;
create trigger feedback_rate before insert on feedback for each row execute function feedback_rate_limit();

-- ---------------------------------------------------------------------
-- Yetki denetimi
-- ---------------------------------------------------------------------

-- Oturumdaki kullanıcının yönetici rolü (yönetici değilse null). İki adımlı doğrulamadan önce de çağrılabilir:
-- panel bununla kişiyi doğrulama ekranına mı yoksa "yetkin yok" ekranına mı göndereceğine karar verir.
create function admin_me() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'role', (select role from admin_users where user_id = auth.uid()),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'));
$$;

create function require_admin(p_min admin_role default 'support') returns admin_role
language plpgsql stable security definer set search_path = public as $$
declare v_role admin_role;
begin
  select role into v_role from admin_users where user_id = auth.uid();
  if v_role is null then raise exception 'admin_required' using errcode = '42501'; end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then raise exception 'mfa_required' using errcode = '42501'; end if;
  if v_role < p_min then raise exception 'owner_required' using errcode = '42501'; end if;
  return v_role;
end $$;

create function admin_log(p_action text, p_target uuid, p_before jsonb, p_after jsonb, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into admin_actions (admin_id, admin_email, action, target_user, target_email, before, after, note)
  values (auth.uid(), (select email from auth.users where id = auth.uid()), p_action, p_target,
          (select email from auth.users where id = p_target), p_before, p_after, nullif(btrim(p_note), ''));
$$;

-- Son etkinlik: son giriş ya da oturumun son yenilenmesi (uygulama açık kaldıkça oturum yenilenir)
create function admin_last_active(p_user uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select greatest(
    (select last_sign_in_at from auth.users where id = p_user),
    (select max(greatest(s.updated_at, s.refreshed_at at time zone 'UTC')) from auth.sessions s where s.user_id = p_user),
    (select max(last_seen_at) from push_tokens where user_id = p_user));
$$;

-- ---------------------------------------------------------------------
-- Genel bakış
-- ---------------------------------------------------------------------
create function admin_overview() returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  perform require_admin();
  with u as (
    select id, created_at, admin_last_active(id) as last_active from auth.users where deleted_at is null
  )
  select json_build_object(
    'users_total', (select count(*) from u),
    'users_new_7d', (select count(*) from u where created_at > now() - interval '7 days'),
    'users_new_30d', (select count(*) from u where created_at > now() - interval '30 days'),
    'active_1d', (select count(*) from u where last_active > now() - interval '1 day'),
    'active_7d', (select count(*) from u where last_active > now() - interval '7 days'),
    'active_30d', (select count(*) from u where last_active > now() - interval '30 days'),
    'pro_active', (select count(*) from subscriptions s where is_pro(s.user_id)),
    'pro_by_provider', (select coalesce(json_object_agg(p, n), '{}') from (
        select coalesce(provider, '—') p, count(*) n from subscriptions s where is_pro(s.user_id) group by 1) x),
    'budgets_total', (select count(*) from budgets where deleted_at is null),
    'budgets_shared', (select count(*) from budgets b where deleted_at is null
                         and (select count(*) from budget_members m where m.budget_id = b.id) > 1),
    'feedback_new', (select count(*) from feedback where status = 'new'),
    'signups_30d', (select json_agg(json_build_object('day', d::date, 'count',
                       (select count(*) from u where u.created_at::date = d::date)) order by d)
                    from generate_series(current_date - 29, current_date, interval '1 day') d),
    'languages', (select coalesce(json_object_agg(l, n), '{}') from (
        select coalesce(p.language, (select t.language from push_tokens t where t.user_id = u.id
                                      order by t.last_seen_at desc limit 1), '—') l, count(*) n
          from u left join profiles p on p.id = u.id group by 1) x),
    'countries', (select coalesce(json_object_agg(country, n), '{}') from (
        select country, count(*) n from budgets where deleted_at is null group by 1) x),
    'platforms', (select coalesce(json_object_agg(platform, n), '{}') from (
        select platform, count(distinct user_id) n from push_tokens group by 1) x)
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Kullanıcılar
-- ---------------------------------------------------------------------
-- p_filter: all | pro | free | admin
create function admin_users_list(p_search text default null, p_filter text default 'all',
                                 p_limit int default 50, p_offset int default 0) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json; v_q text := nullif(btrim(p_search), '');
begin
  perform require_admin();
  with base as (
    select u.id, u.email::text, u.created_at, p.display_name, p.language,
           s.tier, s.provider, s.current_period_end, is_pro(u.id) as pro,
           (select role from admin_users a where a.user_id = u.id) as admin_role
      from auth.users u
      left join profiles p on p.id = u.id
      left join subscriptions s on s.user_id = u.id
     where u.deleted_at is null
       and (v_q is null or u.email ilike '%' || v_q || '%' or p.display_name ilike '%' || v_q || '%' or u.id::text = v_q)
  ), filtered as (
    select * from base
     where case p_filter when 'pro' then pro when 'free' then not pro
                         when 'admin' then admin_role is not null else true end
  )
  select json_build_object(
    'total', (select count(*) from filtered),
    'rows', coalesce((select json_agg(r) from (
      select f.*, admin_last_active(f.id) as last_active,
             (select count(*) from budget_members m join budgets b on b.id = m.budget_id
               where m.user_id = f.id and b.deleted_at is null) as budget_count,
             (select coalesce(array_agg(distinct t.platform), '{}') from push_tokens t where t.user_id = f.id) as platforms
        from filtered f order by f.created_at desc
       limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) r), '[]')
  ) into v;
  return v;
end $$;

create function admin_user(p_id uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  perform require_admin();
  select json_build_object(
    'id', u.id,
    'email', u.email,
    'created_at', u.created_at,
    'email_confirmed_at', u.email_confirmed_at,
    'last_sign_in_at', u.last_sign_in_at,
    'last_active', admin_last_active(u.id),
    'banned_until', u.banned_until,
    'providers', (select coalesce(array_agg(distinct i.provider), '{}') from auth.identities i where i.user_id = u.id),
    'mfa', exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
    'profile', (select json_build_object('display_name', display_name, 'language', language,
                                         'number_format', number_format, 'timezone', timezone)
                  from profiles where id = u.id),
    'subscription', (select row_to_json(s) from subscriptions s where s.user_id = u.id),
    'pro', is_pro(u.id),
    'admin_role', (select role from admin_users where user_id = u.id),
    'budgets', (select coalesce(json_agg(json_build_object(
                   'id', b.id, 'name', b.name, 'role', m.role, 'country', b.country, 'currency', b.base_currency,
                   'created_at', b.created_at,
                   'members', (select count(*) from budget_members x where x.budget_id = b.id)) order by b.created_at), '[]')
                  from budget_members m join budgets b on b.id = m.budget_id
                 where m.user_id = u.id and b.deleted_at is null),
    'devices', (select coalesce(json_agg(json_build_object('platform', platform, 'language', language,
                   'created_at', created_at, 'last_seen_at', last_seen_at) order by last_seen_at desc), '[]')
                  from push_tokens where user_id = u.id),
    'reminders', (select enabled from notification_prefs where user_id = u.id),
    'ai_calls_month', coalesce((select calls from ai_usage where user_id = u.id
                                 and month = date_trunc('month', current_date)::date), 0),
    'ai_limit', ai_monthly_limit(),
    'feedback', (select coalesce(json_agg(f order by f.created_at desc), '[]') from (
                   select id, kind, message, status, platform, app_version, created_at
                     from feedback where user_id = u.id order by created_at desc limit 20) f),
    'actions', (select coalesce(json_agg(a order by a.created_at desc), '[]') from (
                   select id, admin_email, action, before, after, note, created_at
                     from admin_actions where target_user = u.id order by created_at desc limit 20) a)
  ) into v
  from auth.users u where u.id = p_id;
  if v is null then raise exception 'not_found'; end if;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Pro üyeliği elle verme / geri alma (mağaza aboneliklerine dokunmaz)
-- ---------------------------------------------------------------------
-- Ödemeyi mağaza ya da ödeme sağlayıcısı yönetiyorsa elle değiştirilmez
create function is_store_provider(p text) returns boolean language sql immutable as $$
  select coalesce(p in ('revenuecat', 'app_store', 'play', 'stripe'), false)
$$;

create function admin_set_pro(p_user uuid, p_until timestamptz, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_before jsonb; v_after jsonb;
begin
  perform require_admin('owner');
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'not_found'; end if;
  if p_until is not null and p_until <= now() then raise exception 'invalid_date'; end if;
  select to_jsonb(s) into v_before from subscriptions s where s.user_id = p_user;
  if is_store_provider(v_before ->> 'provider') and is_pro(p_user) then
    raise exception 'store_subscription';
  end if;
  insert into subscriptions (user_id, tier, provider, provider_ref, status, current_period_end)
  values (p_user, 'pro', 'admin', null, 'active', p_until)
  on conflict (user_id) do update
    set tier = 'pro', provider = 'admin', provider_ref = null, status = 'active',
        current_period_end = excluded.current_period_end, updated_at = now();
  select to_jsonb(s) into v_after from subscriptions s where s.user_id = p_user;
  perform admin_log(case when (v_before ->> 'tier') = 'pro' and (v_before ->> 'status') in ('active', 'trialing')
                              and coalesce((v_before ->> 'current_period_end')::timestamptz > now(), true)
                         then 'pro.change' else 'pro.grant' end, p_user, v_before, v_after, p_note);
end $$;

create function admin_revoke_pro(p_user uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_before jsonb; v_after jsonb;
begin
  perform require_admin('owner');
  select to_jsonb(s) into v_before from subscriptions s where s.user_id = p_user;
  if v_before is null or (v_before ->> 'tier') <> 'pro' then raise exception 'not_pro'; end if;
  if is_store_provider(v_before ->> 'provider') then raise exception 'store_subscription'; end if;
  update subscriptions set tier = 'free', status = 'canceled', current_period_end = now(), updated_at = now()
   where user_id = p_user;
  select to_jsonb(s) into v_after from subscriptions s where s.user_id = p_user;
  perform admin_log('pro.revoke', p_user, v_before, v_after, p_note);
end $$;

-- ---------------------------------------------------------------------
-- Geri bildirim kutusu
-- ---------------------------------------------------------------------
create function admin_feedback_list(p_status text default null, p_kind text default null,
                                    p_limit int default 50, p_offset int default 0) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  perform require_admin();
  with f as (
    select fb.*, u.email::text as email, p.display_name
      from feedback fb
      left join auth.users u on u.id = fb.user_id
      left join profiles p on p.id = fb.user_id
     where (p_status is null or fb.status = p_status)
       and (p_kind is null or fb.kind::text = p_kind)
  )
  select json_build_object(
    'total', (select count(*) from f),
    'counts', (select coalesce(json_object_agg(status, n), '{}') from (
                 select status, count(*) n from feedback group by 1) x),
    'rows', coalesce((select json_agg(r) from (
               select * from f order by created_at desc
                limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) r), '[]')
  ) into v;
  return v;
end $$;

create function admin_update_feedback(p_id uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v_before jsonb; v_after jsonb; v_user uuid;
begin
  perform require_admin();
  if p_status not in ('new', 'in_progress', 'done', 'wont_fix') then raise exception 'invalid_status'; end if;
  select jsonb_build_object('status', status, 'admin_note', admin_note), user_id into v_before, v_user
    from feedback where id = p_id;
  if v_before is null then raise exception 'not_found'; end if;
  update feedback set status = p_status, admin_note = nullif(btrim(p_note), '') where id = p_id;
  select jsonb_build_object('feedback_id', id, 'status', status, 'admin_note', admin_note) into v_after
    from feedback where id = p_id;
  perform admin_log('feedback.update', v_user, v_before, v_after, null);
end $$;

-- ---------------------------------------------------------------------
-- İşlem kaydı ve ekip (yalnızca owner)
-- ---------------------------------------------------------------------
create function admin_actions_list(p_limit int default 100, p_offset int default 0) returns json
language plpgsql stable security definer set search_path = public as $$
declare v json;
begin
  perform require_admin('owner');
  select json_build_object(
    'total', (select count(*) from admin_actions),
    'rows', coalesce((select json_agg(a) from (
               select * from admin_actions order by created_at desc
                limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0)) a), '[]')
  ) into v;
  return v;
end $$;

create function admin_team() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin('owner');
  return (select coalesce(json_agg(json_build_object(
            'user_id', a.user_id, 'email', u.email, 'role', a.role, 'created_at', a.created_at,
            'mfa', exists (select 1 from auth.mfa_factors f where f.user_id = a.user_id and f.status = 'verified'))
            order by a.created_at), '[]')
            from admin_users a join auth.users u on u.id = a.user_id);
end $$;

-- Var olan bir Savoop hesabını yönetici yapar ya da rolünü değiştirir
create function admin_set_member(p_email text, p_role admin_role) returns void
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_before admin_role;
begin
  perform require_admin('owner');
  select id into v_user from auth.users where lower(email) = lower(btrim(p_email)) and deleted_at is null;
  if v_user is null then raise exception 'not_found'; end if;
  select role into v_before from admin_users where user_id = v_user;
  if v_before = 'owner' and p_role <> 'owner'
     and (select count(*) from admin_users where role = 'owner') = 1 then
    raise exception 'last_owner';
  end if;
  insert into admin_users (user_id, role, created_by) values (v_user, p_role, auth.uid())
  on conflict (user_id) do update set role = excluded.role;
  perform admin_log('team.set', v_user, case when v_before is null then null else jsonb_build_object('role', v_before) end,
                    jsonb_build_object('role', p_role), null);
end $$;

create function admin_remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_before admin_role;
begin
  perform require_admin('owner');
  select role into v_before from admin_users where user_id = p_user;
  if v_before is null then raise exception 'not_found'; end if;
  if v_before = 'owner' and (select count(*) from admin_users where role = 'owner') = 1 then
    raise exception 'last_owner';
  end if;
  delete from admin_users where user_id = p_user;
  perform admin_log('team.remove', p_user, jsonb_build_object('role', v_before), null, null);
end $$;

-- ---------------------------------------------------------------------
-- Yetkiler: yardımcılar dışarı kapalı; admin_* fonksiyonları oturum açmış herkese açık ama içeride denetlenir
-- ---------------------------------------------------------------------
revoke all on function require_admin(admin_role) from public, anon, authenticated;
revoke all on function admin_log(text, uuid, jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function admin_last_active(uuid) from public, anon, authenticated;
revoke all on function feedback_rate_limit() from public, anon, authenticated;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_me()', 'admin_overview()', 'admin_users_list(text, text, int, int)', 'admin_user(uuid)',
    'admin_set_pro(uuid, timestamptz, text)', 'admin_revoke_pro(uuid, text)',
    'admin_feedback_list(text, text, int, int)', 'admin_update_feedback(uuid, text, text)',
    'admin_actions_list(int, int)', 'admin_team()', 'admin_set_member(text, admin_role)', 'admin_remove_member(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
