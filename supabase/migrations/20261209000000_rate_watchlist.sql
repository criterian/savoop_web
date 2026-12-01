-- Özet ekranındaki kurlar: kullanıcının seçtiği kur listesi ve bir önceki güne göre değişim.

-- Önceki günün fiyatı (kur tarihi değişince eski fiyat buraya taşınır)
alter table market_rates
  add column prev_price numeric(16, 4),
  add column prev_date  date;

create or replace function upsert_market_rate(p_code text, p_name text, p_kind holding_kind, p_unit text, p_price numeric,
                                              p_source text, p_date date) returns void
language sql security definer set search_path = public as $$
  insert into market_rates (code, name, kind, unit, price, source, rate_date, fetched_at)
  values (p_code, p_name, p_kind, p_unit, round(p_price, 4), p_source, p_date, now())
  on conflict (code) do update
    set name = excluded.name, price = excluded.price, source = excluded.source,
        prev_price = case when market_rates.rate_date < excluded.rate_date then market_rates.price else market_rates.prev_price end,
        prev_date  = case when market_rates.rate_date < excluded.rate_date then market_rates.rate_date else market_rates.prev_date end,
        rate_date = excluded.rate_date, fetched_at = now()
$$;
revoke execute on function upsert_market_rate(text, text, holding_kind, text, numeric, text, date) from public, anon, authenticated;

-- Kullanıcının özet ekranında görmek istediği kurlar (sıralı)
create table rate_watchlist (
  user_id    uuid not null references auth.users (id) on delete cascade,
  code       text not null references market_rates (code) on delete cascade,
  sort_order smallint not null default 0,
  primary key (user_id, code)
);
alter table rate_watchlist enable row level security;
create policy rate_watchlist_own on rate_watchlist for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Listeyi bütünüyle değiştirir (verilen sırayla). Boş liste: varsayılana döner.
create function set_rate_watchlist(p_codes text[]) returns void
language plpgsql as $$
begin
  if auth.uid() is null then raise exception 'oturum gerekli'; end if;
  if coalesce(array_length(p_codes, 1), 0) > 12 then raise exception 'en fazla 12 kur seçilebilir'; end if;
  delete from rate_watchlist where user_id = auth.uid();
  insert into rate_watchlist (user_id, code, sort_order)
  select auth.uid(), c.code, c.ord
    from unnest(p_codes) with ordinality c(code, ord)
   where exists (select 1 from market_rates m where m.code = c.code)
  on conflict do nothing;
end $$;

-- Özet ekranı: seçili kurlar; hiç seçim yoksa dolar, euro, gram ve çeyrek altın
create function my_rates() returns table (code text, name text, kind holding_kind, unit text, price numeric,
                                          prev_price numeric, change_pct numeric, source text, rate_date date,
                                          fetched_at timestamptz, is_default boolean)
language sql stable as $$
  with chosen as (
    select w.code, w.sort_order from rate_watchlist w where w.user_id = auth.uid()
  ), picked as (
    select code, sort_order, false as is_default from chosen
    union all
    select d.code, d.ord, true from unnest(array['USD', 'EUR', 'GRAM', 'CEYREK']) with ordinality d(code, ord)
     where not exists (select 1 from chosen)
  )
  select m.code, m.name, m.kind, m.unit, m.price, m.prev_price,
         case when m.prev_price > 0 then round((m.price / m.prev_price - 1) * 100, 2) end,
         m.source, m.rate_date, m.fetched_at, p.is_default
    from picked p join market_rates m on m.code = p.code
   order by p.sort_order
$$;

notify pgrst, 'reload schema';
