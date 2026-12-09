-- Kur isteklerini yeniden deneme.
-- Truncgil yanıtları sık sık HTTP/2 hatasıyla yarıda kesiliyor (günde ~%40); tek istek başarısız olunca
-- piyasa altın fiyatları bir saat daha eski kalıyordu. Saatin :15 isteği başarısız olduysa aynı saat
-- içinde 5 dakikada bir yeniden istenir. Önce bekleyen yanıtlar işlenir, sonra hâlâ başarılı yanıtı
-- olmayan kaynak için yeni istek atılır. Başarılı olan kaynağa yeniden istek gitmez.

create function rate_source_url(p_source text) returns text
language sql immutable as $$
  select case p_source
    when 'tcmb'     then 'https://www.tcmb.gov.tr/kurlar/today.xml'
    when 'truncgil' then 'https://finans.truncgil.com/v4/today.json'
    when 'goldapi'  then 'https://api.gold-api.com/price/XAU'
  end
$$;

-- Döndürür: yeniden istenen kaynak sayısı
create function retry_market_rates() returns int
language plpgsql security definer set search_path = public as $$
declare s text; n int := 0; v_hour timestamptz := date_trunc('hour', now());
begin
  if exists (select 1 from rate_fetches where processed_at is null) then
    perform apply_market_rates();
  end if;

  for s in
    select f.source from rate_fetches f
     where f.created_at >= v_hour
     group by f.source
    having not bool_or(coalesce(f.ok, true))   -- bu saat başarılı ya da bekleyen istek yok
  loop
    insert into rate_fetches (request_id, source)
    values (net.http_get(rate_source_url(s), timeout_milliseconds => 20000), s);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function rate_source_url(text) from public, anon, authenticated;
revoke execute on function retry_market_rates() from public, anon, authenticated;

-- :20'den :50'ye 5 dakikada bir (asıl istek :15'te, işleme :17'de)
select cron.schedule('savoop-rates-retry', '20-50/5 * * * *', 'select public.retry_market_rates()');
