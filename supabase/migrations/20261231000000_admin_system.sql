-- Admin paneli, aşama 2: sistemin durumu.
-- Zamanlanmış işler, kur kaynakları, bildirimler, yapay zekâ kullanımı ve ekstre içe aktarma tek bir
-- salt okunur fonksiyondan gelir. Kullanıcıların işlemleri ve tutarları burada da dönmez.
--
-- Not: pg_net yanıtları (net._http_response) yaklaşık 6 saat tutulur; hata metinleri bu yüzden yalnızca
-- yakın zamandaki istekler için görünür. Başarı/başarısızlık sayıları rate_fetches'ta 7 gün durur.

create function admin_system() returns json
language plpgsql stable security definer set search_path = public as $$
declare v json; v_month date := date_trunc('month', current_date)::date;
begin
  perform require_admin();

  with
  -- Zamanlanmış işler: son çalışma, son 24 saatteki başarısız çalışmalar
  jobs as (
    select j.jobname, j.schedule, j.active,
           last.status as last_status, last.start_time as last_start, last.end_time as last_end,
           last.return_message as last_message,
           (select count(*) from cron.job_run_details d
             where d.jobid = j.jobid and d.start_time > now() - interval '24 hours') as runs_24h,
           (select count(*) from cron.job_run_details d
             where d.jobid = j.jobid and d.start_time > now() - interval '24 hours' and d.status = 'failed') as failed_24h,
           fail.start_time as last_fail_at, fail.return_message as last_fail_message
      from cron.job j
      left join lateral (select * from cron.job_run_details d where d.jobid = j.jobid
                          order by d.start_time desc limit 1) last on true
      left join lateral (select * from cron.job_run_details d where d.jobid = j.jobid and d.status = 'failed'
                          order by d.start_time desc limit 1) fail on true
     where j.jobname like 'savoop-%'
  ),
  -- Kur kaynakları (TCMB, truncgil, gold-api): 24 saat ve 7 gün başarı oranı
  sources as (
    select rf.source,
           count(*) filter (where rf.created_at > now() - interval '24 hours' and rf.ok) as ok_24h,
           count(*) filter (where rf.created_at > now() - interval '24 hours' and rf.ok = false) as fail_24h,
           count(*) filter (where rf.ok) as ok_7d,
           count(*) filter (where rf.ok = false) as fail_7d,
           max(rf.created_at) filter (where rf.ok) as last_ok
      from rate_fetches rf group by rf.source
  ),
  -- Son başarısız istekler ve nedenleri (yanıt hâlâ duruyorsa)
  fetch_errors as (
    select rf.source, rf.created_at,
           case
             when r.id is null then 'Yanıt kaydı yok (süresi dolmuş ya da hiç gelmemiş)'
             when r.error_msg is not null then r.error_msg
             when r.status_code <> 200 then 'HTTP ' || r.status_code
             else 'Yanıt çözümlenemedi (' || coalesce(length(r.content), 0) || ' bayt)'
           end as reason
      from rate_fetches rf
      left join net._http_response r on r.id = rf.request_id
     where rf.ok = false
     order by rf.created_at desc limit 12
  ),
  -- Bildirim gönderimleri: hatırlatmalar push_log'da, kur alarmları rate_alerts'te
  push_days as (
    select d::date as day,
           (select count(*) from push_log l where l.sent_at::date = d::date) as reminders,
           (select count(*) from rate_alerts a where a.triggered_at::date = d::date) as alerts
      from generate_series(current_date - 13, current_date, interval '1 day') d
  ),
  -- Expo'nun döndüğü hata biletleri (yanıtı hâlâ duran gönderimler)
  push_tickets as (
    select t
      from net._http_response r
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(r.content::jsonb -> 'data') = 'array' then r.content::jsonb -> 'data' else '[]'::jsonb end) t
     where r.id in (select distinct request_id from push_log where request_id is not null)
       and r.status_code = 200 and pg_input_is_valid(r.content, 'jsonb')
  ),
  ai_months as (
    select month, count(*) as users, sum(calls) as calls
      from ai_usage where month > v_month - interval '6 months' group by month
  )
  select json_build_object(
    'checked_at', now(),
    'jobs', (select coalesce(json_agg(row_to_json(jobs) order by jobname), '[]') from jobs),
    'sources', (select coalesce(json_agg(row_to_json(sources) order by source), '[]') from sources),
    'fetch_errors', (select coalesce(json_agg(row_to_json(fetch_errors)), '[]') from fetch_errors),
    'rates', (select coalesce(json_agg(json_build_object(
                'code', code, 'name', name, 'kind', kind, 'unit', unit, 'price', price,
                'source', source, 'rate_date', rate_date, 'fetched_at', fetched_at) order by kind, code), '[]')
                from market_rates),
    'push', json_build_object(
      'tokens', (select count(*) from push_tokens),
      'users', (select count(distinct user_id) from push_tokens),
      'by_platform', (select coalesce(json_object_agg(platform, n), '{}') from (
          select coalesce(platform, '—') platform, count(*) n from push_tokens group by 1) x),
      'stale_tokens', (select count(*) from push_tokens where last_seen_at < now() - interval '60 days'),
      'days', (select json_agg(row_to_json(push_days) order by day) from push_days),
      'tickets_ok', (select count(*) from push_tickets where t ->> 'status' = 'ok'),
      'ticket_errors', (select coalesce(json_object_agg(e, n), '{}') from (
          select coalesce(t -> 'details' ->> 'error', t ->> 'message', 'Bilinmeyen') e, count(*) n
            from push_tickets where t ->> 'status' = 'error' group by 1) x)
    ),
    'ai', json_build_object(
      'limit', ai_monthly_limit(),
      'month', v_month,
      'calls', (select coalesce(sum(calls), 0) from ai_usage where month = v_month),
      'users', (select count(*) from ai_usage where month = v_month and calls > 0),
      'at_limit', (select count(*) from ai_usage where month = v_month and calls >= ai_monthly_limit()),
      'months', (select coalesce(json_agg(row_to_json(ai_months) order by month), '[]') from ai_months),
      'top', (select coalesce(json_agg(x order by x.calls desc), '[]') from (
          select a.user_id, u.email::text as email, a.calls
            from ai_usage a left join auth.users u on u.id = a.user_id
           where a.month = v_month order by a.calls desc limit 10) x)
    ),
    'imports', json_build_object(
      'by_status', (select coalesce(json_object_agg(status, n), '{}') from (
          select status::text, count(*) n from statement_imports
           where created_at > now() - interval '30 days' group by 1) x),
      'stuck', (select count(*) from statement_imports
                 where status in ('uploaded', 'parsing') and updated_at < now() - interval '1 hour'),
      'failed', (select coalesce(json_agg(x order by x.created_at desc), '[]') from (
          select i.id, i.created_at, i.file_type, i.error, i.created_by as user_id, u.email::text as email
            from statement_imports i left join auth.users u on u.id = i.created_by
           where i.status = 'failed' order by i.created_at desc limit 20) x)
    )
  ) into v;
  return v;
end $$;

-- Menüdeki uyarı rozeti için hafif özet: kaç sorun var?
-- Sorun: son çalışması başarısız ya da 2 saatten uzun süredir çalışmamış iş; 2 saatten eski kur kaynağı;
-- 1 saatten uzun süredir takılı içe aktarma.
create function admin_system_alerts() returns int
language plpgsql stable security definer set search_path = public as $$
declare n int;
begin
  perform require_admin();
  select
    (select count(*) from cron.job j
      where j.jobname like 'savoop-%' and j.active
        and not exists (select 1 from cron.job_run_details d where d.jobid = j.jobid
                         and d.start_time > now() - interval '2 hours' and d.status = 'succeeded'))
  + (select count(*) from (select source from market_rates group by source
                             having max(fetched_at) < now() - interval '2 hours') s)
  + (select count(*) from statement_imports
      where status in ('uploaded', 'parsing') and updated_at < now() - interval '1 hour')
  into n;
  return n;
end $$;

revoke all on function admin_system() from public, anon;
revoke all on function admin_system_alerts() from public, anon;
grant execute on function admin_system() to authenticated;
grant execute on function admin_system_alerts() to authenticated;

notify pgrst, 'reload schema';
