-- Ülke varsayılanları. TR: asgari ödeme %40 (kullanıcı Ayarlar'dan değiştirebilir)
insert into country_settings (country, min_payment_rate) values ('TR', 0.40);

-- Türkiye resmî tatilleri 2026–2027
-- full: son ödeme sonraki iş gününe kayar · half (arife / 28 Ekim): kaymaz
-- Dini bayram tarihleri Diyanet takvimine göredir; resmî duyuru çıkınca teyit edin.
insert into holidays (country, day, kind, name) values
  ('TR', '2026-01-01', 'full', 'Yılbaşı'),
  ('TR', '2026-03-19', 'half', 'Ramazan Bayramı arifesi'),
  ('TR', '2026-03-20', 'full', 'Ramazan Bayramı 1. gün'),
  ('TR', '2026-03-21', 'full', 'Ramazan Bayramı 2. gün'),
  ('TR', '2026-03-22', 'full', 'Ramazan Bayramı 3. gün'),
  ('TR', '2026-04-23', 'full', 'Ulusal Egemenlik ve Çocuk Bayramı'),
  ('TR', '2026-05-01', 'full', 'Emek ve Dayanışma Günü'),
  ('TR', '2026-05-19', 'full', 'Atatürk''ü Anma, Gençlik ve Spor Bayramı'),
  ('TR', '2026-05-26', 'half', 'Kurban Bayramı arifesi'),
  ('TR', '2026-05-27', 'full', 'Kurban Bayramı 1. gün'),
  ('TR', '2026-05-28', 'full', 'Kurban Bayramı 2. gün'),
  ('TR', '2026-05-29', 'full', 'Kurban Bayramı 3. gün'),
  ('TR', '2026-05-30', 'full', 'Kurban Bayramı 4. gün'),
  ('TR', '2026-07-15', 'full', 'Demokrasi ve Milli Birlik Günü'),
  ('TR', '2026-08-30', 'full', 'Zafer Bayramı'),
  ('TR', '2026-10-28', 'half', 'Cumhuriyet Bayramı arifesi'),
  ('TR', '2026-10-29', 'full', 'Cumhuriyet Bayramı'),
  ('TR', '2027-01-01', 'full', 'Yılbaşı'),
  ('TR', '2027-03-08', 'half', 'Ramazan Bayramı arifesi'),
  ('TR', '2027-03-09', 'full', 'Ramazan Bayramı 1. gün'),
  ('TR', '2027-03-10', 'full', 'Ramazan Bayramı 2. gün'),
  ('TR', '2027-03-11', 'full', 'Ramazan Bayramı 3. gün'),
  ('TR', '2027-04-23', 'full', 'Ulusal Egemenlik ve Çocuk Bayramı'),
  ('TR', '2027-05-01', 'full', 'Emek ve Dayanışma Günü'),
  ('TR', '2027-05-15', 'half', 'Kurban Bayramı arifesi'),
  ('TR', '2027-05-16', 'full', 'Kurban Bayramı 1. gün'),
  ('TR', '2027-05-17', 'full', 'Kurban Bayramı 2. gün'),
  ('TR', '2027-05-18', 'full', 'Kurban Bayramı 3. gün'),
  ('TR', '2027-05-19', 'full', 'Kurban Bayramı 4. gün · Atatürk''ü Anma, Gençlik ve Spor Bayramı'),
  ('TR', '2027-07-15', 'full', 'Demokrasi ve Milli Birlik Günü'),
  ('TR', '2027-08-30', 'full', 'Zafer Bayramı'),
  ('TR', '2027-10-28', 'half', 'Cumhuriyet Bayramı arifesi'),
  ('TR', '2027-10-29', 'full', 'Cumhuriyet Bayramı')
on conflict do nothing;
