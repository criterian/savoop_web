-- Admin paneli, aşama 3: referans veriler ve uygulama ayarları.
--
-- * app_config: tek satırlık uygulama ayarları. Yapay zekâ kotası (önceden kodda sabit 300), hızlı giriş
--   açma-kapama, platform başına en düşük desteklenen sürüm ve mağaza bağlantıları.
-- * announcements: uygulama içi duyurular. Metinler dil başına (jsonb: {"tr": "...", "en": "..."});
--   istemci kendi dilini, yoksa İngilizceyi, o da yoksa Türkçeyi gösterir.
-- * app_status(platform): istemcilerin tek sorgusu. Oturum açmadan da çağrılabilir (eski sürüm uyarısı
--   giriş ekranında da görünmeli).
-- * admin_* fonksiyonları: ayarları, ülke varsayılanlarını, resmî tatilleri ve duyuruları yönetir.
--   Görüntüleme her yöneticiye açık, değişiklik yalnızca sahibe; her değişiklik admin_actions'a yazılır.
--
-- Not: resmî tatil değişikliği, daha önce oluşturulmuş ödeme tarihlerini geriye dönük kaydırmaz;
-- yeni oluşturulan kayıtlarda ve istemcinin kart dönemi hesabında geçerli olur.

create table app_config (
  id                      boolean primary key default true check (id),
  ai_monthly_limit        int not null default 300 check (ai_monthly_limit between 0 and 100000),
  ai_quick_entry_enabled  boolean not null default true,
  min_version_ios         text check (min_version_ios ~ '^\d+(\.\d+){0,2}$'),
  min_version_android     text check (min_version_android ~ '^\d+(\.\d+){0,2}$'),
  store_url_ios           text check (store_url_ios ~ '^https://'),
  store_url_android       text check (store_url_android ~ '^https://'),
  updated_at              timestamptz not null default now(),
  updated_by              uuid references auth.users (id) on delete set null
);
alter table app_config enable row level security;   -- politika yok: app_status ve admin_* üzerinden
insert into app_config default values;

create table announcements (
  id          uuid primary key default gen_random_uuid(),
  title       jsonb not null check (jsonb_typeof(title) = 'object' and title <> '{}'),
  body        jsonb not null default '{}' check (jsonb_typeof(body) = 'object'),
  tone        text not null default 'info' check (tone in ('info', 'warning')),
  platforms   text[] not null default array['ios', 'android', 'web']
                check (platforms <@ array['ios', 'android', 'web'] and cardinality(platforms) > 0),
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz check (ends_at is null or ends_at > starts_at),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now()
);
create trigger announcements_updated before update on announcements for each row execute function set_updated_at();
alter table announcements enable row level security;

-- Kota artık ayardan okunur (önceden immutable sabit)
create or replace function ai_monthly_limit() returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select ai_monthly_limit from app_config), 300)
$$;

-- İstemcilerin açılış sorgusu: en düşük sürüm, mağaza bağlantısı ve yayındaki duyurular
create function app_status(p_platform text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'min_version', case p_platform when 'ios' then c.min_version_ios when 'android' then c.min_version_android end,
    'store_url', case p_platform when 'ios' then c.store_url_ios when 'android' then c.store_url_android end,
    'ai_quick_entry', c.ai_quick_entry_enabled,
    'announcements', coalesce((
      select json_agg(json_build_object('id', a.id, 'title', a.title, 'body', a.body, 'tone', a.tone) order by a.starts_at desc)
        from announcements a
       where a.active and p_platform = any (a.platforms)
         and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())), '[]')
  )
  from app_config c
$$;
grant execute on function app_status(text) to anon, authenticated;

-- Hızlı giriş kapalıysa kota harcanmadan reddedilir
CREATE OR REPLACE FUNCTION public.ai_quick_entry_context(p_budget uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare v_calls int; v_month date := date_trunc('month', current_date)::date;
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if not is_pro() then raise exception 'pro_required'; end if;
  if not coalesce((select ai_quick_entry_enabled from app_config), true) then raise exception 'ai_disabled'; end if;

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
end $$

;

-- ---------------------------------------------------------------------
-- Admin: okuma
-- ---------------------------------------------------------------------
create function admin_settings() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_admin();
  return json_build_object(
    'now', now(),
    'config', (select row_to_json(c) from app_config c),
    'countries', (select coalesce(json_agg(row_to_json(s) order by s.country), '[]') from country_settings s),
    'holidays', (select coalesce(json_agg(row_to_json(h) order by h.country, h.day), '[]') from holidays h
                  where h.day >= date_trunc('year', current_date) - interval '1 year'),
    'announcements', (select coalesce(json_agg(row_to_json(a) order by a.created_at desc), '[]') from announcements a)
  );
end $$;

-- ---------------------------------------------------------------------
-- Admin: değişiklik (yalnızca sahip, kayda geçer)
-- ---------------------------------------------------------------------
-- p: değişecek alanlar. Bilinmeyen alan reddedilir; boş metin null olur.
create function admin_update_config(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_before jsonb; v_after jsonb; k text;
begin
  perform require_admin('owner');
  for k in select jsonb_object_keys(p) loop
    if k not in ('ai_monthly_limit', 'ai_quick_entry_enabled', 'min_version_ios', 'min_version_android',
                 'store_url_ios', 'store_url_android') then
      raise exception 'invalid_field';
    end if;
  end loop;
  select to_jsonb(c) into v_before from app_config c;
  update app_config set
    ai_monthly_limit       = case when p ? 'ai_monthly_limit' then (p ->> 'ai_monthly_limit')::int else ai_monthly_limit end,
    ai_quick_entry_enabled = case when p ? 'ai_quick_entry_enabled' then (p ->> 'ai_quick_entry_enabled')::boolean else ai_quick_entry_enabled end,
    min_version_ios        = case when p ? 'min_version_ios' then nullif(btrim(p ->> 'min_version_ios'), '') else min_version_ios end,
    min_version_android    = case when p ? 'min_version_android' then nullif(btrim(p ->> 'min_version_android'), '') else min_version_android end,
    store_url_ios          = case when p ? 'store_url_ios' then nullif(btrim(p ->> 'store_url_ios'), '') else store_url_ios end,
    store_url_android      = case when p ? 'store_url_android' then nullif(btrim(p ->> 'store_url_android'), '') else store_url_android end,
    updated_at = now(), updated_by = auth.uid();
  select to_jsonb(c) into v_after from app_config c;
  if v_before - 'updated_at' - 'updated_by' is distinct from v_after - 'updated_at' - 'updated_by' then
    perform admin_log('config.update', null, v_before - 'updated_at' - 'updated_by', v_after - 'updated_at' - 'updated_by', null);
  end if;
end $$;

create function admin_set_country(p_country text, p_min_payment_rate numeric) returns void
language plpgsql security definer set search_path = public as $$
declare v_before jsonb; v_c char(2) := upper(btrim(p_country));
begin
  perform require_admin('owner');
  if v_c !~ '^[A-Z]{2}$' then raise exception 'invalid_country'; end if;
  if p_min_payment_rate is null or p_min_payment_rate < 0 or p_min_payment_rate > 1 then raise exception 'invalid_rate'; end if;
  select to_jsonb(s) - 'updated_at' into v_before from country_settings s where country = v_c;
  insert into country_settings (country, min_payment_rate) values (v_c, p_min_payment_rate)
  on conflict (country) do update set min_payment_rate = excluded.min_payment_rate, updated_at = now();
  perform admin_log('country.set', null, v_before,
                    jsonb_build_object('country', v_c, 'min_payment_rate', p_min_payment_rate), null);
end $$;

-- p_old_day: düzenlenen tatilin eski tarihi (yeni eklerken null)
create function admin_save_holiday(p_country text, p_day date, p_kind holiday_kind, p_name text, p_old_day date) returns void
language plpgsql security definer set search_path = public as $$
declare v_before jsonb; v_c char(2) := upper(btrim(p_country)); v_name text := nullif(btrim(p_name), '');
begin
  perform require_admin('owner');
  if v_c !~ '^[A-Z]{2}$' then raise exception 'invalid_country'; end if;
  if p_day is null or v_name is null or char_length(v_name) > 120 then raise exception 'invalid_holiday'; end if;
  if p_old_day is not null then
    select to_jsonb(h) into v_before from holidays h where country = v_c and day = p_old_day;
    if v_before is null then raise exception 'not_found'; end if;
    delete from holidays where country = v_c and day = p_old_day;
  end if;
  if exists (select 1 from holidays where country = v_c and day = p_day) then raise exception 'holiday_exists'; end if;
  insert into holidays (country, day, kind, name) values (v_c, p_day, p_kind, v_name);
  perform admin_log(case when p_old_day is null then 'holiday.add' else 'holiday.update' end, null, v_before,
                    jsonb_build_object('country', v_c, 'day', p_day, 'kind', p_kind, 'name', v_name), null);
end $$;

create function admin_delete_holiday(p_country text, p_day date) returns void
language plpgsql security definer set search_path = public as $$
declare v_before jsonb;
begin
  perform require_admin('owner');
  delete from holidays where country = upper(btrim(p_country)) and day = p_day returning to_jsonb(holidays.*) into v_before;
  if v_before is null then raise exception 'not_found'; end if;
  perform admin_log('holiday.delete', null, v_before, null, null);
end $$;

-- p_id null: yeni duyuru. title/body: {"tr": "...", "en": "..."}; boş diller atılır.
create function admin_save_announcement(p_id uuid, p_title jsonb, p_body jsonb, p_tone text, p_platforms text[],
                                        p_starts_at timestamptz, p_ends_at timestamptz, p_active boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_before jsonb; v_after jsonb; v_id uuid; v_title jsonb; v_body jsonb;
begin
  perform require_admin('owner');
  select coalesce(jsonb_object_agg(key, btrim(value)), '{}') into v_title
    from jsonb_each_text(coalesce(p_title, '{}')) where nullif(btrim(value), '') is not null;
  select coalesce(jsonb_object_agg(key, btrim(value)), '{}') into v_body
    from jsonb_each_text(coalesce(p_body, '{}')) where nullif(btrim(value), '') is not null;
  if v_title = '{}' then raise exception 'title_required'; end if;
  if exists (select 1 from jsonb_each_text(v_title) where char_length(value) > 120)
     or exists (select 1 from jsonb_each_text(v_body) where char_length(value) > 1000) then
    raise exception 'too_long';
  end if;
  if p_id is null then
    insert into announcements (title, body, tone, platforms, starts_at, ends_at, active, created_by)
    values (v_title, v_body, coalesce(p_tone, 'info'), coalesce(p_platforms, array['ios', 'android', 'web']),
            coalesce(p_starts_at, now()), p_ends_at, coalesce(p_active, true), auth.uid())
    returning id, to_jsonb(announcements.*) into v_id, v_after;
  else
    select to_jsonb(a) into v_before from announcements a where id = p_id;
    if v_before is null then raise exception 'not_found'; end if;
    update announcements set title = v_title, body = v_body, tone = coalesce(p_tone, tone),
           platforms = coalesce(p_platforms, platforms), starts_at = coalesce(p_starts_at, starts_at),
           ends_at = p_ends_at, active = coalesce(p_active, active)
     where id = p_id
    returning id, to_jsonb(announcements.*) into v_id, v_after;
  end if;
  perform admin_log(case when p_id is null then 'announcement.create' else 'announcement.update' end, null,
                    v_before - 'updated_at' - 'created_at' - 'created_by', v_after - 'updated_at' - 'created_at' - 'created_by', null);
  return v_id;
end $$;

create function admin_delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_before jsonb;
begin
  perform require_admin('owner');
  delete from announcements where id = p_id returning to_jsonb(announcements.*) into v_before;
  if v_before is null then raise exception 'not_found'; end if;
  perform admin_log('announcement.delete', null, v_before - 'updated_at' - 'created_at' - 'created_by', null, null);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_settings()', 'admin_update_config(jsonb)', 'admin_set_country(text, numeric)',
    'admin_save_holiday(text, date, holiday_kind, text, date)', 'admin_delete_holiday(text, date)',
    'admin_save_announcement(uuid, jsonb, jsonb, text, text[], timestamptz, timestamptz, boolean)',
    'admin_delete_announcement(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
