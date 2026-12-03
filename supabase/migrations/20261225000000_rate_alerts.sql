-- Pro: kur ve altın alarmları.
-- Kullanıcı bir kur için hedef fiyat girer ("üstüne çıkınca" ya da "altına inince"). Kurlar her saat
-- :17'de işlenir; :19'daki iş koşulu sağlanan alarmları tetikler (tek seferlik), kullanıcının
-- cihazlarına Expo ile bildirim gönderir. Tetiklenen alarm listede kalır; kullanıcı yeniden kurabilir.

create table rate_alerts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  code            text not null references market_rates (code) on delete cascade,
  direction       text not null check (direction in ('above', 'below')),
  target          numeric(16, 4) not null check (target > 0),
  created_price   numeric(16, 4),               -- kurulduğu andaki fiyat
  triggered_at    timestamptz,                  -- null: bekliyor
  triggered_price numeric(16, 4),
  created_at      timestamptz not null default now()
);
create index rate_alerts_waiting on rate_alerts (code) where triggered_at is null;
create index rate_alerts_owner on rate_alerts (user_id);
alter table rate_alerts enable row level security;
create policy own_rate_alerts_read on rate_alerts for select using (user_id = auth.uid());
create policy own_rate_alerts_delete on rate_alerts for delete using (user_id = auth.uid());
grant select, delete on rate_alerts to authenticated;

create or replace function rate_alert_limit() returns int language sql immutable as $$ select 20 $$;

-- "45,12 ₺"; 1 ₺'nin altındaki kurlarda dört ondalık
create or replace function tr_price(p numeric) returns text language sql immutable as $$
  select translate(to_char(p, case when p < 1 then 'FM999G999G990D0000' else 'FM999G999G990D00' end), ',.', '.,') || ' ₺'
$$;

-- Alarm kurar ya da düzenler (düzenleme yeniden kurar). Koşul şu an zaten sağlanıyorsa kurmaz.
create or replace function save_rate_alert(p_code text, p_direction text, p_target numeric, p_alert uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_alert; m market_rates;
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  if not is_pro() then raise exception 'pro_required'; end if;
  if p_direction not in ('above', 'below') then raise exception 'yön geçersiz'; end if;
  if p_target is null or p_target <= 0 then raise exception 'hedef fiyat sıfırdan büyük olmalı'; end if;
  select * into m from market_rates where code = p_code;
  if not found then raise exception 'bu kur henüz alınamadı'; end if;
  if p_direction = 'above' and m.price >= p_target then raise exception 'rate_alert_already_above'; end if;
  if p_direction = 'below' and m.price <= p_target then raise exception 'rate_alert_already_below'; end if;

  if v_id is null then
    if (select count(*) from rate_alerts where user_id = auth.uid()) >= rate_alert_limit() then
      raise exception 'rate_alert_limit';
    end if;
    insert into rate_alerts (user_id, code, direction, target, created_price)
    values (auth.uid(), p_code, p_direction, round(p_target, 4), m.price) returning id into v_id;
  else
    update rate_alerts
       set code = p_code, direction = p_direction, target = round(p_target, 4), created_price = m.price,
           triggered_at = null, triggered_price = null, created_at = now()
     where id = v_id and user_id = auth.uid();
    if not found then raise exception 'alarm bulunamadı'; end if;
  end if;
  return v_id;
end $$;
grant execute on function save_rate_alert(text, text, numeric, uuid) to authenticated;

-- Koşulu sağlanan bekleyen alarmları tetikler ve bildirim gönderir. Tetiklenen alarm sayısını döner.
-- Yalnızca Pro üyeliği sürenlerin alarmları çalışır.
create or replace function check_rate_alerts() returns int
language plpgsql security definer set search_path = public as $$
declare v_batch jsonb; v_total int; v_msgs int; v_from int := 0;
begin
  -- aynı işlem içinde ikinci çağrıda (testler) eski tablolar kalmasın
  drop table if exists _fired;
  drop table if exists _msgs;
  create temp table _fired on commit drop as
    with hit as (
      update rate_alerts a
         set triggered_at = now(), triggered_price = m.price
        from market_rates m
       where m.code = a.code and a.triggered_at is null and is_pro(a.user_id)
         and ((a.direction = 'above' and m.price >= a.target) or (a.direction = 'below' and m.price <= a.target))
      returning a.id, a.user_id, a.direction, a.target, m.price, m.name, m.kind
    )
    select * from hit;
  select count(*) into v_total from _fired;

  create temp table _msgs on commit drop as
    select row_number() over (order by f.id, t.token) as rn, t.token, f.id,
           f.name || ' ' || tr_price(f.target) || case f.direction when 'above' then ' üstüne çıktı' else ' altına indi' end as title,
           'Şu an ' || tr_price(f.price) || case f.kind when 'fx' then ' (TCMB alış)' else ' (piyasa alış)' end
             || '. Alarm kapandı; istersen Savoop''ta yeniden kur.' as body
      from _fired f join push_tokens t on t.user_id = f.user_id;
  select count(*) into v_msgs from _msgs;

  while v_from < v_msgs loop
    select jsonb_agg(jsonb_build_object('to', token, 'title', title, 'body', body, 'sound', 'default',
                                        'data', jsonb_build_object('kind', 'rate-alert', 'alert', id)) order by rn)
      into v_batch from _msgs where rn > v_from and rn <= v_from + 100;
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_batch,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
    v_from := v_from + 100;
  end loop;
  return v_total;
end $$;
revoke execute on function check_rate_alerts() from public, anon, authenticated;

-- Kurlar :17'de işlenir; iki dakika sonra alarmlar
select cron.schedule('savoop-rate-alerts', '19 * * * *', 'select public.check_rate_alerts()');

notify pgrst, 'reload schema';
