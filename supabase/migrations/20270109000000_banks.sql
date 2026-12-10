-- Banka kataloğu: ad, baş harfler, renk, EFT kodu (TR IBAN'ın 5.–9. haneleri) ve addan tanıma için takma adlar.
-- Logo (logo_path) şimdilik boş; uygulamalar bankanın renginde baş harf gösterir.
-- accounts.bank_code: kullanıcının seçtiği banka. Boşsa uygulama IBAN'dan ya da addan tahmin eder.

create table banks (
  code text primary key check (code ~ '^[a-z0-9]{2,30}$'),
  name text not null,
  initials text not null check (length(initials) between 1 and 3),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  ink text not null default '#FFFFFF' check (ink ~ '^#[0-9A-Fa-f]{6}$'),
  eft_code char(5) unique check (eft_code ~ '^[0-9]{5}$'),
  -- küçük harf, Türkçe harfler sadeleştirilmiş ("yapi kredi"); kelime sınırında aranır
  aliases text[] not null default '{}',
  logo_path text,
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);

alter table banks enable row level security;
create policy banks_read on banks for select to anon, authenticated using (true);
grant select on banks to anon, authenticated;

insert into banks (code, name, initials, color, ink, eft_code, aliases, sort_order) values
  ('ziraat',        'Ziraat Bankası',   'ZB',  '#E30A17', '#FFFFFF', '00010', '{ziraat,ziraat bankasi,bankkart}', 10),
  ('isbank',        'İş Bankası',       'İŞ',  '#0A3D91', '#FFFFFF', '00064', '{is bankasi,isbank,is bank,turkiye is bankasi,maximum,maximiles,maxi}', 20),
  ('garanti',       'Garanti BBVA',     'GB',  '#00865A', '#FFFFFF', '00062', '{garanti,garanti bbva,bonus,miles smiles,shop fly,money bonus}', 30),
  ('yapikredi',     'Yapı Kredi',       'YK',  '#004C97', '#FFFFFF', '00067', '{yapi kredi,yapikredi,ykb,world card,worldcard,adios}', 40),
  ('akbank',        'Akbank',           'AK',  '#DC0005', '#FFFFFF', '00046', '{akbank,axess,wings}', 50),
  ('vakifbank',     'VakıfBank',        'VB',  '#FDB913', '#1A1A1A', '00015', '{vakifbank,vakif bank,vakif,vakiflar bankasi}', 60),
  ('halkbank',      'Halkbank',         'HB',  '#005DAA', '#FFFFFF', '00012', '{halkbank,halk bank,halk bankasi,paraf}', 70),
  ('qnb',           'QNB',              'QNB', '#5B0E4F', '#FFFFFF', '00111', '{qnb,qnb finansbank,finansbank,cardfinans}', 80),
  ('enpara',        'Enpara',           'EN',  '#6E2C8C', '#FFFFFF', null,    '{enpara,enpara com}', 90),
  ('denizbank',     'DenizBank',        'DB',  '#0066B3', '#FFFFFF', '00134', '{denizbank,deniz bank,deniz}', 100),
  ('teb',           'TEB',              'TEB', '#00A551', '#FFFFFF', '00032', '{teb,turk ekonomi bankasi}', 110),
  ('ing',           'ING',              'ING', '#FF6200', '#FFFFFF', '00099', '{ing,ing bank}', 120),
  ('kuveytturk',    'Kuveyt Türk',      'KT',  '#00926F', '#FFFFFF', '00205', '{kuveyt turk,kuveyt}', 130),
  ('turkiyefinans', 'Türkiye Finans',   'TF',  '#00A0AF', '#FFFFFF', '00206', '{turkiye finans}', 140),
  ('albaraka',      'Albaraka Türk',    'AT',  '#00A19C', '#FFFFFF', '00203', '{albaraka}', 150),
  ('ziraatkatilim', 'Ziraat Katılım',   'ZK',  '#00703C', '#FFFFFF', '00209', '{ziraat katilim}', 160),
  ('vakifkatilim',  'Vakıf Katılım',    'VK',  '#B8862B', '#FFFFFF', '00210', '{vakif katilim}', 170),
  ('emlakkatilim',  'Emlak Katılım',    'EK',  '#00A3E0', '#FFFFFF', '00211', '{emlak katilim}', 180),
  ('sekerbank',     'Şekerbank',        'ŞB',  '#008C45', '#FFFFFF', '00059', '{sekerbank,seker bank}', 190),
  ('fibabanka',     'Fibabanka',        'FB',  '#E2001A', '#FFFFFF', '00103', '{fibabanka,fiba}', 200),
  ('odeabank',      'Odeabank',         'OB',  '#4B2A85', '#FFFFFF', '00146', '{odeabank,odea}', 210),
  ('hsbc',          'HSBC',             'HS',  '#DB0011', '#FFFFFF', '00123', '{hsbc,advantage}', 220),
  ('anadolubank',   'Anadolubank',      'AB',  '#003E7E', '#FFFFFF', '00135', '{anadolubank}', 230),
  ('alternatifbank','Alternatif Bank',  'AB',  '#E31E24', '#FFFFFF', '00124', '{alternatif bank,alternatifbank,abank}', 240),
  ('burgan',        'Burgan Bank',      'BB',  '#1C3F94', '#FFFFFF', '00125', '{burgan}', 250);

alter table accounts
  add column bank_code text references banks(code) on update cascade on delete set null;

-- Hesabın ya da kartın bankası; null: otomatik (IBAN'dan / addan)
create or replace function set_account_bank(p_account uuid, p_code text) returns void
language plpgsql as $$
declare a accounts;
begin
  select * into a from accounts where id = p_account and deleted_at is null;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_code is not null and a.kind not in ('bank', 'credit_card') then raise exception 'banka yalnızca banka hesabına ya da karta eklenir'; end if;
  update accounts set bank_code = nullif(p_code, '') where id = p_account;
end $$;

revoke execute on function set_account_bank(uuid, text) from public, anon;
grant execute on function set_account_bank(uuid, text) to authenticated;

notify pgrst, 'reload schema';
