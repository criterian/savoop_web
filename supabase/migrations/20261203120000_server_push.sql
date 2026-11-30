-- Sunucudan push hatırlatmaları (Expo Push Service).
-- Her saat başı pg_cron, tercih ettiği saate gelen kullanıcılar için yaklaşan ödemeleri seçer
-- ve pg_net ile Expo'ya gönderir. Aynı hatırlatma bir kez gönderilir (push_log).
-- Böylece webde yapılan değişiklikler, telefonda uygulama açılmadan da bildirimlere yansır.

create extension if not exists pg_cron;

-- Kullanıcının bildirim tercihleri (cihazdaki tercihlerle aynı alanlar)
create table notification_prefs (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  enabled        boolean not null default false,
  days_before    smallint not null default 1 check (days_before in (0, 1, 3)),
  hour           smallint not null default 9 check (hour between 0 and 23),
  statement_cut  boolean not null default false,
  timezone       text not null default 'Europe/Istanbul',
  updated_at     timestamptz not null default now()
);
alter table notification_prefs enable row level security;
create policy own_notification_prefs on notification_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create trigger notification_prefs_updated before update on notification_prefs for each row execute function set_updated_at();

alter table push_tokens add column if not exists last_seen_at timestamptz not null default now();

-- Gönderim kaydı: aynı hatırlatma ikinci kez gönderilmez
create table push_log (
  user_id       uuid not null references auth.users (id) on delete cascade,
  reminder_key  text not null,
  sent_at       timestamptz not null default now(),
  request_id    bigint,
  primary key (user_id, reminder_key)
);
alter table push_log enable row level security;   -- istemci erişmez; yalnızca zamanlanmış iş yazar

-- Cihaz token'ı kaydı. Aynı token başka kullanıcıdaysa (cihazda hesap değişti) bu kullanıcıya geçer.
create or replace function register_push_token(p_token text, p_platform text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'oturum gerekli'; end if;
  if p_token !~ '^Expo(nent)?PushToken\[.+\]$' then raise exception 'geçersiz push token'; end if;
  insert into push_tokens (user_id, token, platform) values (auth.uid(), p_token, p_platform)
  on conflict (token) do update set user_id = auth.uid(), platform = excluded.platform, last_seen_at = now();
end $$;

create or replace function unregister_push_token(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from push_tokens where token = p_token and user_id = auth.uid();
$$;

-- "17.705 ₺"
create or replace function tr_money(p numeric) returns text language sql immutable as $$
  select replace(to_char(round(p), 'FM999G999G999G990'), ',', '.') || ' ₺'
$$;

-- p_now anında gönderilmesi gereken hatırlatmalar (henüz gönderilmemiş olanlar).
-- Kullanıcının yerel saati tercih ettiği saate eşitse: son ödemesi N gün sonra ve bugün olan
-- ödemeler; istenirse bugün kesimi olan ekstreler.
create or replace function pending_push_reminders(p_now timestamptz default now())
returns table (user_id uuid, token text, reminder_key text, title text, body text)
language sql stable security definer set search_path = public as $$
  with prefs as (
    select np.*, (p_now at time zone np.timezone)::date as local_day
      from notification_prefs np
     where np.enabled and extract(hour from p_now at time zone np.timezone) = np.hour
  ),
  offsets as (
    select p.user_id, p.local_day, p.statement_cut, o.off
      from prefs p
      cross join lateral (select distinct unnest(array[p.days_before, 0]) as off) o
  ),
  items as (
    select o.user_id, o.off, u.*
      from offsets o
      join budget_members m on m.user_id = o.user_id
      cross join lateral upcoming_payments(m.budget_id, o.local_day, o.off) u
     where u.due_date = o.local_day + o.off
       and (u.kind <> 'card_statement' or (o.statement_cut and o.off = 0))
  ),
  msgs as (
    select i.user_id,
           i.kind || ':' || i.title || ':' || i.due_date || ':' || i.off as reminder_key,
           case
             when i.kind = 'card_statement' then i.title || ' · hesap kesimi bugün'
             when i.kind = 'card_due' then i.title || ' · son ödeme ' || case i.off when 0 then 'bugün' when 1 then 'yarın' else i.off || ' gün sonra' end
             else i.title || ' · ödeme ' || case i.off when 0 then 'bugün' when 1 then 'yarın' else i.off || ' gün sonra' end
           end as title,
           case
             when i.kind = 'card_statement' then
               case when coalesce(i.amount, 0) > 0 then 'Ekstre tahmini ' || tr_money(i.amount) || '.' else 'Bu dönemin ekstresi bugün kesiliyor.' end
             when i.kind = 'card_due' then
               'Ekstre ' || case when coalesce(i.amount, 0) > 0 then case when i.is_estimate then '~' else '' end || tr_money(i.amount) else 'tutarı' end
               || '. Ödedikten sonra Savoop''ta ödendi olarak işaretle.'
             else
               case when coalesce(i.amount, 0) > 0 then case when i.is_estimate then '~' else '' end || tr_money(i.amount) else 'Tutar henüz belli değil' end
               || coalesce(' · ' || i.account_name, '')
           end as body
      from items i
  )
  select m.user_id, t.token, m.reminder_key, m.title, m.body
    from msgs m
    join push_tokens t on t.user_id = m.user_id
   where not exists (select 1 from push_log l where l.user_id = m.user_id and l.reminder_key = m.reminder_key);
$$;

-- Bekleyen hatırlatmaları Expo'ya gönderir (100'lük paketler), push_log'a yazar. Gönderilen mesaj sayısını döner.
create or replace function send_push_reminders(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public as $$
declare v_batch jsonb; v_req bigint; v_total int; v_from int := 0;
begin
  create temp table _pending on commit drop as
    select row_number() over (order by user_id, reminder_key, token) as rn, *
      from pending_push_reminders(p_now);
  select count(*) into v_total from _pending;
  while v_from < v_total loop
    select jsonb_agg(jsonb_build_object('to', token, 'title', title, 'body', body, 'sound', 'default',
                                        'data', jsonb_build_object('kind', 'payment-reminder')) order by rn)
      into v_batch from _pending where rn > v_from and rn <= v_from + 100;
    select net.http_post(
             url := 'https://exp.host/--/api/v2/push/send',
             body := v_batch,
             headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb)
      into v_req;
    insert into push_log (user_id, reminder_key, request_id)
    select distinct user_id, reminder_key, v_req from _pending where rn > v_from and rn <= v_from + 100
    on conflict do nothing;
    v_from := v_from + 100;
  end loop;
  -- 90 günden eski kayıtlar temizlenir
  delete from push_log where sent_at < now() - interval '90 days';
  return v_total;
end $$;

revoke execute on function pending_push_reminders(timestamptz) from public, anon, authenticated;
revoke execute on function send_push_reminders(timestamptz) from public, anon, authenticated;

-- Her saatin 5. dakikasında
select cron.schedule('savoop-push-reminders', '5 * * * *', 'select public.send_push_reminders()');
