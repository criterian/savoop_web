-- Otomatik kurlar: döviz TCMB'den (resmî, iş günleri ~15:30), altın Türkiye piyasa fiyatlarından
-- (finans.truncgil.com, resmî değil). Ons altın (gold-api.com, USD) gram altın için yedek.
-- Saatlik iş: istekleri pg_net ile gönderir, iki dakika sonra yanıtları işler ve
-- otomatik fiyatlı varlıkları günceller.

create table market_rates (
  code        text primary key,          -- USD, EUR, GRAM, CEYREK, ...
  name        text not null,
  kind        holding_kind not null,     -- fx | gold
  unit        text not null,             -- USD, gram, adet
  price       numeric(16, 4) not null check (price > 0),  -- 1 birimin TL karşılığı (alış)
  source      text not null,
  rate_date   date not null,
  fetched_at  timestamptz not null default now()
);
alter table market_rates enable row level security;
create policy market_rates_read on market_rates for select to authenticated using (true);

create table rate_fetches (
  request_id   bigint primary key,
  source       text not null check (source in ('tcmb', 'truncgil', 'goldapi')),
  created_at   timestamptz not null default now(),
  processed_at timestamptz,
  ok           boolean
);
alter table rate_fetches enable row level security;  -- yalnızca sunucu işleri erişir

-- Varlık hangi kura bağlı (null: fiyat elle girilir)
alter table holdings add column price_code text references market_rates (code) on delete set null;

-- ---------------------------------------------------------------------------
-- Ayrıştırıcılar
-- ---------------------------------------------------------------------------

-- TCMB today.xml → döviz alış kuru (1 birim için)
create function parse_tcmb(p_xml text)
returns table (code text, name text, price numeric, rate_date date)
language sql immutable as $$
  with doc as (select xmlparse(document p_xml) as x),
       d as (select to_date((xpath('/Tarih_Date/@Tarih', x))[1]::text, 'DD.MM.YYYY') as day from doc),
       c as (select unnest(xpath('/Tarih_Date/Currency', x)) as cur from doc)
  select (xpath('/Currency/@CurrencyCode', cur))[1]::text,
         coalesce(n.name, (xpath('/Currency/@CurrencyCode', cur))[1]::text),
         round(nullif((xpath('/Currency/ForexBuying/text()', cur))[1]::text, '')::numeric
               / nullif((xpath('/Currency/Unit/text()', cur))[1]::text, '')::numeric, 6),
         d.day
    from c cross join d
    left join (values ('USD', 'Amerikan doları'), ('EUR', 'Euro'), ('GBP', 'İngiliz sterlini'), ('CHF', 'İsviçre frangı'),
                      ('JPY', 'Japon yeni'), ('CAD', 'Kanada doları'), ('AUD', 'Avustralya doları'), ('DKK', 'Danimarka kronu'),
                      ('SEK', 'İsveç kronu'), ('NOK', 'Norveç kronu'), ('SAR', 'Suudi riyali'), ('KWD', 'Kuveyt dinarı'),
                      ('RUB', 'Rus rublesi'), ('CNY', 'Çin yuanı'), ('AED', 'BAE dirhemi'), ('QAR', 'Katar riyali'),
                      ('AZN', 'Azerbaycan manatı'), ('RON', 'Rumen leyi'), ('BGN', 'Bulgar levası'), ('KRW', 'Güney Kore wonu'),
                      ('PKR', 'Pakistan rupisi'), ('IRR', 'İran riyali'), ('KZT', 'Kazak tengesi')) n(code, name)
           on n.code = (xpath('/Currency/@CurrencyCode', cur))[1]::text
   where nullif((xpath('/Currency/ForexBuying/text()', cur))[1]::text, '') is not null
     and (xpath('/Currency/@CurrencyCode', cur))[1]::text <> 'XDR'   -- özel çekme hakkı, para birimi değil
$$;

-- Altın türleri: kaynak anahtarı → bizim kod, ad, birim
create function gold_catalog()
returns table (src_key text, code text, name text, unit text)
language sql immutable as $$
  values ('GRA', 'GRAM', 'Gram altın', 'gram'),
         ('HAS', 'HAS', 'Has altın', 'gram'),
         ('CEYREKALTIN', 'CEYREK', 'Çeyrek altın', 'adet'),
         ('YARIMALTIN', 'YARIM', 'Yarım altın', 'adet'),
         ('TAMALTIN', 'TAM', 'Tam altın', 'adet'),
         ('CUMHURIYETALTINI', 'CUMHURIYET', 'Cumhuriyet altını', 'adet'),
         ('ATAALTIN', 'ATA', 'Ata altın', 'adet'),
         ('RESATALTIN', 'RESAT', 'Reşat altın', 'adet'),
         ('HAMITALTIN', 'HAMIT', 'Hamit altın', 'adet'),
         ('IKIBUCUKALTIN', 'IKIBUCUK', 'İkibuçuk altın', 'adet'),
         ('BESLIALTIN', 'BESLI', 'Beşli altın', 'adet'),
         ('GREMSEALTIN', 'GREMSE', 'Gremse altın', 'adet'),
         ('YIA', 'AYAR22', '22 ayar bilezik', 'gram'),
         ('18AYARALTIN', 'AYAR18', '18 ayar altın', 'gram'),
         ('14AYARALTIN', 'AYAR14', '14 ayar altın', 'gram'),
         ('GUMUS', 'GUMUS', 'Gram gümüş', 'gram')
$$;

-- finans.truncgil.com today.json → altın fiyatları (alış; yoksa satış)
create function parse_truncgil(p_json text)
returns table (code text, name text, unit text, price numeric, rate_date date)
language sql immutable as $$
  with j as (select p_json::jsonb as v)
  select g.code, g.name, g.unit,
         coalesce(nullif((j.v -> g.src_key ->> 'Buying')::numeric, 0), nullif((j.v -> g.src_key ->> 'Selling')::numeric, 0)),
         coalesce(left(j.v ->> 'Update_Date', 10)::date, current_date)
    from j, gold_catalog() g
   where coalesce(nullif((j.v -> g.src_key ->> 'Buying')::numeric, 0), nullif((j.v -> g.src_key ->> 'Selling')::numeric, 0)) is not null
$$;

-- ---------------------------------------------------------------------------
-- Çekme ve işleme
-- ---------------------------------------------------------------------------
create function request_market_rates() returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into rate_fetches (request_id, source)
  values (net.http_get('https://www.tcmb.gov.tr/kurlar/today.xml', timeout_milliseconds => 20000), 'tcmb'),
         (net.http_get('https://finans.truncgil.com/v4/today.json', timeout_milliseconds => 20000), 'truncgil'),
         (net.http_get('https://api.gold-api.com/price/XAU', timeout_milliseconds => 20000), 'goldapi');
end $$;

-- Kurları kaydeder ve bağlı varlıkların fiyatını günceller
create function upsert_market_rate(p_code text, p_name text, p_kind holding_kind, p_unit text, p_price numeric,
                                   p_source text, p_date date) returns void
language sql security definer set search_path = public as $$
  insert into market_rates (code, name, kind, unit, price, source, rate_date, fetched_at)
  values (p_code, p_name, p_kind, p_unit, round(p_price, 4), p_source, p_date, now())
  on conflict (code) do update
    set name = excluded.name, price = excluded.price, source = excluded.source,
        rate_date = excluded.rate_date, fetched_at = now()
$$;

create function apply_market_rates() returns int
language plpgsql security definer set search_path = public as $$
declare f record; r record; n int := 0; v_xau numeric; v_usd numeric;
begin
  for f in
    select rf.request_id, rf.source, resp.status_code, resp.content
      from rate_fetches rf
      join net._http_response resp on resp.id = rf.request_id
     where rf.processed_at is null
     order by rf.request_id
  loop
    begin
      if f.status_code <> 200 or f.content is null then raise exception 'http %', f.status_code; end if;
      if f.source = 'tcmb' then
        for r in select * from parse_tcmb(f.content) loop
          perform upsert_market_rate(r.code, r.name, 'fx', r.code, r.price, 'TCMB', r.rate_date);
          n := n + 1;
        end loop;
      elsif f.source = 'truncgil' then
        for r in select * from parse_truncgil(f.content) loop
          perform upsert_market_rate(r.code, r.name, 'gold', r.unit, r.price, 'Piyasa', r.rate_date);
          n := n + 1;
        end loop;
      elsif f.source = 'goldapi' then
        v_xau := (f.content::jsonb ->> 'price')::numeric;
        select price into v_usd from market_rates where code = 'USD';
        if v_xau > 0 and v_usd > 0 then
          perform upsert_market_rate('ONS', 'Ons altın', 'gold', 'ons', v_xau * v_usd, 'gold-api × TCMB', current_date);
          n := n + 1;
          -- gram altın yedeği: piyasa fiyatı 6 saatten eskiyse onstan hesapla (24 ayar, 31,1035 g)
          if not exists (select 1 from market_rates where code = 'GRAM' and fetched_at > now() - interval '6 hours') then
            perform upsert_market_rate('GRAM', 'Gram altın', 'gold', 'gram', v_xau * v_usd / 31.1035, 'gold-api × TCMB', current_date);
          end if;
        end if;
      end if;
      update rate_fetches set processed_at = now(), ok = true where request_id = f.request_id;
    exception when others then
      update rate_fetches set processed_at = now(), ok = false where request_id = f.request_id;
    end;
  end loop;

  -- yanıtı hiç gelmeyenler
  update rate_fetches set processed_at = now(), ok = false
   where processed_at is null and created_at < now() - interval '15 minutes';
  delete from rate_fetches where created_at < now() - interval '7 days';

  -- otomatik fiyatlı varlıklar
  update holdings h set unit_price = m.price, price_on = m.rate_date
    from market_rates m
   where h.price_code = m.code and (h.unit_price is distinct from m.price or h.price_on is distinct from m.rate_date);
  return n;
end $$;

revoke execute on function request_market_rates() from public, anon, authenticated;
revoke execute on function apply_market_rates() from public, anon, authenticated;
revoke execute on function upsert_market_rate(text, text, holding_kind, text, numeric, text, date) from public, anon, authenticated;

select cron.schedule('savoop-rates-request', '15 * * * *', 'select public.request_market_rates()');
select cron.schedule('savoop-rates-apply', '17 * * * *', 'select public.apply_market_rates()');

-- ---------------------------------------------------------------------------
-- Varlık kaydı: kura bağlıysa fiyat kurdan gelir
-- ---------------------------------------------------------------------------
drop function if exists save_holding(uuid, holding_kind, text, text, numeric, numeric, date, numeric, text, uuid);
create function save_holding(
  p_budget uuid, p_kind holding_kind, p_name text, p_unit text, p_quantity numeric, p_unit_price numeric default null,
  p_price_on date default current_date, p_cost_total numeric default null, p_note text default null,
  p_holding uuid default null, p_price_code text default null
) returns uuid
language plpgsql as $$
declare v_id uuid := p_holding; m market_rates;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'ad gerekli'; end if;
  if p_quantity is null or p_quantity < 0 then raise exception 'miktar sıfır ya da daha büyük olmalı'; end if;
  if p_price_code is not null then
    select * into m from market_rates where code = p_price_code;
    if not found then raise exception 'bu kur henüz alınamadı; fiyatı elle gir'; end if;
    p_unit_price := m.price;
    p_price_on := m.rate_date;
  end if;
  if p_unit_price is null or p_unit_price < 0 then raise exception 'birim fiyat sıfır ya da daha büyük olmalı'; end if;
  if p_holding is null then
    insert into holdings (budget_id, kind, name, unit, quantity, unit_price, price_on, cost_total, note, price_code)
    values (p_budget, p_kind, trim(p_name), coalesce(nullif(trim(p_unit), ''), 'adet'), p_quantity, p_unit_price,
            coalesce(p_price_on, current_date), p_cost_total, nullif(trim(p_note), ''), p_price_code)
    returning id into v_id;
  else
    update holdings
       set kind = p_kind, name = trim(p_name), unit = coalesce(nullif(trim(p_unit), ''), 'adet'), quantity = p_quantity,
           unit_price = p_unit_price, price_on = coalesce(p_price_on, current_date), cost_total = p_cost_total,
           note = nullif(trim(p_note), ''), price_code = p_price_code
     where id = p_holding and budget_id = p_budget;
    if not found then raise exception 'kayıt bulunamadı'; end if;
  end if;
  return v_id;
end $$;

-- Elle fiyat: otomatik güncellemeyi kapatır (aynı birimdeki elle fiyatlı kayıtlar birlikte güncellenir)
create or replace function set_holding_price(p_holding uuid, p_unit_price numeric, p_price_on date default current_date) returns void
language plpgsql as $$
declare h holdings;
begin
  select * into h from holdings where id = p_holding;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(h.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_unit_price is null or p_unit_price < 0 then raise exception 'birim fiyat sıfır ya da daha büyük olmalı'; end if;
  update holdings set unit_price = p_unit_price, price_on = coalesce(p_price_on, current_date), price_code = null
   where id = h.id
      or (budget_id = h.budget_id and kind = h.kind and lower(unit) = lower(h.unit) and price_code is null
          and h.kind in ('fx', 'gold'));
end $$;

notify pgrst, 'reload schema';
