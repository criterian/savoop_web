-- =====================================================================
-- Kişisel bütçe uygulaması · ilk şema
-- Hedef: Supabase (Postgres 15+), self-hosted (Coolify)
-- Tüm para tutarları numeric(14,2), tüm id'ler uuid (istemci üretebilir:
-- çevrimdışı çalışma için mobil taraf uuid v7 üretip gönderir).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enum'lar
-- ---------------------------------------------------------------------
create type member_role       as enum ('owner', 'editor', 'viewer');
create type account_kind      as enum ('bank', 'cash', 'credit_card', 'savings', 'other');
create type category_kind     as enum ('expense', 'income');
create type txn_kind          as enum ('expense', 'income', 'refund', 'transfer', 'card_payment');
create type entry_source      as enum ('manual', 'import', 'recurring', 'system');
create type holiday_kind      as enum ('full', 'half');
create type statement_status  as enum ('open', 'closed', 'paid', 'partially_paid');
create type plan_entry_mode   as enum ('total', 'monthly', 'each');
create type plan_status       as enum ('active', 'completed', 'cancelled');
create type installment_status as enum ('scheduled', 'billed', 'cancelled');
create type recurring_kind    as enum ('income', 'fixed_expense', 'variable_expense');
create type estimate_method   as enum ('fixed', 'avg3', 'last', 'same_month_last_year', 'manual');
create type occurrence_status as enum ('planned', 'paid', 'skipped');
create type import_status     as enum ('uploaded', 'parsing', 'review', 'committed', 'failed');
create type import_decision   as enum ('pending', 'accept', 'skip', 'merge');
create type plan_tier         as enum ('free', 'pro');

-- ---------------------------------------------------------------------
-- Ortak: updated_at tetikleyicisi
-- ---------------------------------------------------------------------
create function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Kullanıcı profili ve abonelik
-- ---------------------------------------------------------------------
create table profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text,
  locale        text not null default 'tr-TR',
  timezone      text not null default 'Europe/Istanbul',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Mağaza aboneliklerini (App Store / Play / web) webhook yazar; istemci yalnızca okur.
create table subscriptions (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  tier               plan_tier not null default 'free',
  provider           text,                 -- 'revenuecat', 'app_store', 'play', 'stripe'
  provider_ref       text,
  status             text not null default 'active',
  current_period_end timestamptz,
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Bütçe (çalışma alanı) ve üyeler
-- Bir kullanıcının birden çok bütçesi olabilir; eşle ortak bütçe ileride
-- yalnızca budget_members'a satır eklemekle açılır.
-- ---------------------------------------------------------------------
create table budgets (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  base_currency     char(3) not null default 'TRY',
  period_start_day  smallint not null default 1 check (period_start_day between 1 and 31), -- ay devir günü
  country           char(2) not null default 'TR',   -- tatil takvimi ve ülke varsayılanları
  min_payment_rate  numeric(5, 4) check (min_payment_rate between 0 and 1), -- Ayarlar: boşsa ülke varsayılanı
  created_by        uuid not null references auth.users (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);

create table budget_members (
  budget_id  uuid not null references budgets (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       member_role not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (budget_id, user_id)
);

-- Bütçeyi oluşturan kişi otomatik owner olur.
create function add_budget_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into budget_members (budget_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict do nothing;
  return new;
end $$;

create trigger budgets_owner after insert on budgets
  for each row execute function add_budget_owner();

-- RLS yardımcıları
create function is_budget_member(p_budget uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from budget_members
                 where budget_id = p_budget and user_id = auth.uid());
$$;

create function can_edit_budget(p_budget uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from budget_members
                 where budget_id = p_budget and user_id = auth.uid()
                   and role in ('owner', 'editor'));
$$;

-- ---------------------------------------------------------------------
-- Referans veriler: resmî tatiller ve döviz kurları (herkes okur, servis yazar)
-- ---------------------------------------------------------------------
create table holidays (
  country  char(2) not null,
  day      date not null,
  kind     holiday_kind not null,   -- full: ödeme kayar · half (arife): kaymaz
  name     text not null,
  primary key (country, day)
);

-- Ülke varsayılanları (Ayarlar'da bütçe bazında ezilebilir)
create table country_settings (
  country           char(2) primary key,
  min_payment_rate  numeric(5, 4) not null check (min_payment_rate between 0 and 1),
  updated_at        timestamptz not null default now()
);

create table fx_rates (
  rate_date  date not null,
  base       char(3) not null,
  quote      char(3) not null,
  rate       numeric(18, 8) not null check (rate > 0),  -- 1 base = rate quote
  source     text not null default 'tcmb',
  primary key (rate_date, base, quote)
);

-- ---------------------------------------------------------------------
-- Hesaplar ve kredi kartları
-- ---------------------------------------------------------------------
create table accounts (
  id               uuid primary key default gen_random_uuid(),
  budget_id        uuid not null references budgets (id) on delete cascade,
  kind             account_kind not null,
  name             text not null,
  currency         char(3) not null default 'TRY',
  opening_balance  numeric(14, 2) not null default 0,
  is_archived      boolean not null default false,
  sort_order       int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz
);
create index on accounts (budget_id);

create table credit_cards (
  account_id             uuid primary key references accounts (id) on delete cascade,
  budget_id              uuid not null references budgets (id) on delete cascade,
  last4                  char(4),
  credit_limit           numeric(14, 2),
  due_day                smallint not null check (due_day between 1 and 31),         -- son ödeme günü
  statement_day          smallint check (statement_day between 1 and 31),            -- boşsa due - offset
  statement_offset_days  smallint not null default 10 check (statement_offset_days between 1 and 28),
  min_payment_rate       numeric(5, 4) check (min_payment_rate between 0 and 1),    -- boşsa bütçe ayarı, o da boşsa ülke varsayılanı
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Kategoriler
-- ---------------------------------------------------------------------
create table categories (
  id                   uuid primary key default gen_random_uuid(),
  budget_id            uuid not null references budgets (id) on delete cascade,
  parent_id            uuid references categories (id) on delete set null,
  kind                 category_kind not null default 'expense',
  name                 text not null,
  color                text,
  icon                 text,
  include_in_estimate  boolean not null default true,   -- tahmini bütçeye girsin mi
  sort_order           int not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz
);
create index on categories (budget_id);

-- ---------------------------------------------------------------------
-- Kart ekstreleri (her döngü için bir satır; ilk ihtiyaçta oluşturulur)
-- ---------------------------------------------------------------------
create table card_statements (
  id                 uuid primary key default gen_random_uuid(),
  budget_id          uuid not null references budgets (id) on delete cascade,
  card_account_id    uuid not null references credit_cards (account_id) on delete cascade,
  period_start       date not null,          -- önceki kesimin ertesi günü
  statement_date     date not null,          -- hesap kesim
  original_due_date  date not null,          -- kaydırılmamış son ödeme
  due_date           date not null,          -- iş gününe kaydırılmış son ödeme
  imported_total     numeric(14, 2),         -- ekstre yüklendiyse bankanın tutarı
  min_payment        numeric(14, 2),
  status             statement_status not null default 'open',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (card_account_id, statement_date)
);
create index on card_statements (budget_id, due_date);

-- ---------------------------------------------------------------------
-- Taksit planları ve taksitler
-- ---------------------------------------------------------------------
create table installment_plans (
  id                  uuid primary key default gen_random_uuid(),
  budget_id           uuid not null references budgets (id) on delete cascade,
  card_account_id     uuid not null references credit_cards (account_id),
  category_id         uuid references categories (id) on delete set null,
  description         text not null,
  purchase_date       date not null,
  currency            char(3) not null default 'TRY',
  total_amount        numeric(14, 2) check (total_amount > 0),   -- 'total' modunda zorunlu
  monthly_amount      numeric(14, 2) check (monthly_amount > 0), -- 'monthly' modunda zorunlu
  installment_count   smallint not null check (installment_count between 1 and 60),
  bonus_installments  smallint not null default 0 check (bonus_installments >= 0), -- artı taksit (bilgi amaçlı; count'a dahil)
  defer_cycles        smallint not null default 0 check (defer_cycles between 0 and 12),
  entry_mode          plan_entry_mode not null,
  status              plan_status not null default 'active',
  cancelled_on        date,
  note                text,
  created_by          uuid references auth.users (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz,
  check (entry_mode <> 'total'   or total_amount   is not null),
  check (entry_mode <> 'monthly' or monthly_amount is not null)
);
create index on installment_plans (budget_id);

create table installments (
  id            uuid primary key default gen_random_uuid(),
  budget_id     uuid not null references budgets (id) on delete cascade,
  plan_id       uuid not null references installment_plans (id) on delete cascade,
  seq           smallint not null,
  amount        numeric(14, 2) not null check (amount >= 0),
  statement_id  uuid references card_statements (id) on delete set null,
  due_date      date not null,             -- düştüğü ekstrenin (kaydırılmış) son ödeme günü
  status        installment_status not null default 'scheduled',
  updated_at    timestamptz not null default now(),
  unique (plan_id, seq)
);
create index on installments (budget_id, due_date);

-- ---------------------------------------------------------------------
-- Tekrarlayan kalemler: gelir, sabit gider (kira, telefon), değişken fatura
-- ---------------------------------------------------------------------
create table recurring_items (
  id                    uuid primary key default gen_random_uuid(),
  budget_id             uuid not null references budgets (id) on delete cascade,
  kind                  recurring_kind not null,
  name                  text not null,
  category_id           uuid references categories (id) on delete set null,
  account_id            uuid references accounts (id) on delete set null, -- ödeme/tahsil hesabı (kart olabilir)
  currency              char(3) not null default 'TRY',
  amount                numeric(14, 2),             -- sabit tutar ya da manuel tahmin
  estimate_method       estimate_method not null default 'fixed',
  day_of_month          smallint not null check (day_of_month between 1 and 31),
  shift_to_business_day boolean not null default false,
  start_date            date not null,
  end_date              date,                        -- ya end_date ya months_count
  months_count          smallint check (months_count > 0),
  reminder_days_before  smallint default 3,
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz,
  check (estimate_method <> 'fixed' or amount is not null),
  check (kind <> 'variable_expense' or estimate_method <> 'fixed')
);
create index on recurring_items (budget_id);

create table recurring_occurrences (
  id               uuid primary key default gen_random_uuid(),
  budget_id        uuid not null references budgets (id) on delete cascade,
  item_id          uuid not null references recurring_items (id) on delete cascade,
  due_date         date not null,
  expected_amount  numeric(14, 2),
  actual_amount    numeric(14, 2),          -- gerçek fatura girilince tahminin yerini alır
  status           occurrence_status not null default 'planned',
  statement_id     uuid references card_statements (id) on delete set null, -- karttan ödeniyorsa
  updated_at       timestamptz not null default now(),
  unique (item_id, due_date)
);
create index on recurring_occurrences (budget_id, due_date);

-- ---------------------------------------------------------------------
-- Ekstre içe aktarma
-- ---------------------------------------------------------------------
create table statement_imports (
  id               uuid primary key default gen_random_uuid(),
  budget_id        uuid not null references budgets (id) on delete cascade,
  card_account_id  uuid references credit_cards (account_id) on delete set null,
  storage_path     text not null,            -- Supabase Storage: statements/<budget>/<id>.pdf
  file_type        text not null check (file_type in ('pdf', 'csv', 'xlsx')),
  status           import_status not null default 'uploaded',
  statement_id     uuid references card_statements (id) on delete set null,
  error            text,
  created_by       uuid references auth.users (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table import_rows (
  id                     uuid primary key default gen_random_uuid(),
  budget_id              uuid not null references budgets (id) on delete cascade,
  import_id              uuid not null references statement_imports (id) on delete cascade,
  row_no                 int not null,
  occurred_on            date not null,
  description            text not null,
  amount                 numeric(14, 2) not null,
  currency               char(3) not null default 'TRY',
  installment_seq        smallint,           -- "3/9" gibi satırlar için
  installment_count      smallint,
  suggested_category_id  uuid references categories (id) on delete set null,
  matched_transaction_id uuid,
  matched_plan_id        uuid references installment_plans (id) on delete set null,
  decision               import_decision not null default 'pending',
  unique (import_id, row_no)
);

-- ---------------------------------------------------------------------
-- İşlemler (gerçekleşen hareketler)
-- Kart borcu ödemesi 'card_payment' türündedir ve harcama sayılmaz
-- (çift sayımı önler). Taksitler burada değil, installments tablosunda.
-- ---------------------------------------------------------------------
create table transactions (
  id                  uuid primary key default gen_random_uuid(),
  budget_id           uuid not null references budgets (id) on delete cascade,
  account_id          uuid not null references accounts (id),
  counter_account_id  uuid references accounts (id),    -- transfer / kart ödemesinde karşı hesap
  category_id         uuid references categories (id) on delete set null,
  kind                txn_kind not null,
  occurred_on         date not null,
  amount              numeric(14, 2) not null check (amount > 0),  -- işlem para biriminde, hep pozitif
  currency            char(3) not null,
  fx_rate             numeric(18, 8) not null default 1,            -- currency -> bütçe ana para birimi
  amount_base         numeric(14, 2) not null,                      -- ana para biriminde
  description         text,
  statement_id        uuid references card_statements (id) on delete set null,
  occurrence_id       uuid references recurring_occurrences (id) on delete set null,
  import_row_id       uuid references import_rows (id) on delete set null,
  source              entry_source not null default 'manual',
  created_by          uuid references auth.users (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz,
  check (kind not in ('transfer', 'card_payment') or counter_account_id is not null)
);
create index on transactions (budget_id, occurred_on);
create index on transactions (account_id, occurred_on);
create index on transactions (statement_id);

-- Bütçenin kategori bazlı elle girilmiş tahminleri (yoksa otomatik hesaplanır)
create table category_estimates (
  budget_id     uuid not null references budgets (id) on delete cascade,
  category_id   uuid not null references categories (id) on delete cascade,
  period_start  date not null,
  amount        numeric(14, 2) not null check (amount >= 0),
  updated_at    timestamptz not null default now(),
  primary key (budget_id, category_id, period_start)
);

-- Bildirimler
create table push_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  token       text not null unique,
  platform    text not null check (platform in ('ios', 'android', 'web')),
  created_at  timestamptz not null default now()
);

-- =====================================================================
-- TARİH KURALLARI
-- =====================================================================

-- Ayın verilen gününü, ayda o gün yoksa son güne sabitler (31 → 28/29/30).
create function clamp_day(p_year int, p_month int, p_day int) returns date
language sql immutable as $$
  select make_date(p_year, p_month,
    least(p_day, extract(day from (make_date(p_year, p_month, 1) + interval '1 month - 1 day'))::int));
$$;

-- Hafta sonu veya tam gün resmî tatilse sonraki iş gününe kaydırır.
-- Arife (half) kaydırma sebebi değildir.
create function next_business_day(p_date date, p_country char(2) default 'TR') returns date
language plpgsql stable as $$
declare d date := p_date;
begin
  while extract(isodow from d) in (6, 7)
     or exists (select 1 from holidays h where h.country = p_country and h.day = d and h.kind = 'full')
  loop
    d := d + 1;
  end loop;
  return d;
end $$;

-- Ay devir gününe göre bir tarihin içinde bulunduğu bütçe dönemi.
create function budget_period(p_start_day int, p_date date,
                              out period_start date, out period_end date)
language plpgsql immutable as $$
declare this_start date := clamp_day(extract(year from p_date)::int, extract(month from p_date)::int, p_start_day);
        base date;
begin
  if p_date >= this_start then
    period_start := this_start;
  else
    base := (date_trunc('month', p_date) - interval '1 month')::date;
    period_start := clamp_day(extract(year from base)::int, extract(month from base)::int, p_start_day);
  end if;
  base := (date_trunc('month', period_start) + interval '1 month')::date;
  period_end := clamp_day(extract(year from base)::int, extract(month from base)::int, p_start_day) - 1;
end $$;

-- Son ödemesi verilen ayda olan döngünün tarihleri.
-- Kesim: statement_day girildiyse o gün (son ödemeden önce kalacak şekilde),
-- girilmediyse kaydırılmamış son ödeme - offset gün. Kesim tatilden etkilenmez.
create function card_cycle_for_due_month(p_card uuid, p_year int, p_month int,
  out original_due_date date, out due_date date, out statement_date date)
language plpgsql stable as $$
declare c credit_cards; cn char(2); prev date;
begin
  select * into c from credit_cards where account_id = p_card;
  if not found then raise exception 'kart bulunamadı: %', p_card; end if;
  select b.country into cn from budgets b where b.id = c.budget_id;

  original_due_date := clamp_day(p_year, p_month, c.due_day);
  due_date := next_business_day(original_due_date, cn);

  if c.statement_day is null then
    statement_date := original_due_date - c.statement_offset_days;
  else
    statement_date := clamp_day(p_year, p_month, c.statement_day);
    if statement_date >= original_due_date then           -- kesim önceki ayda
      prev := (make_date(p_year, p_month, 1) - interval '1 month')::date;
      statement_date := clamp_day(extract(year from prev)::int, extract(month from prev)::int, c.statement_day);
    end if;
  end if;
end $$;

-- Bir harcama tarihinin düştüğü döngü: kesim tarihi >= harcama tarihi olan ilk döngü.
-- p_shift > 0 ise o döngüden N döngü sonrası (taksit / erteleme için).
create function card_cycle_for_date(p_card uuid, p_date date, p_shift int default 0,
  out statement_date date, out original_due_date date, out due_date date, out period_start date)
language plpgsql stable as $$
declare m date := date_trunc('month', p_date)::date; i int; r record; prev record;
begin
  for i in 0..3 loop
    select * into r from card_cycle_for_due_month(p_card,
      extract(year from m + make_interval(months => i))::int,
      extract(month from m + make_interval(months => i))::int);
    if r.statement_date >= p_date then
      m := (m + make_interval(months => i + p_shift))::date;
      exit;
    end if;
  end loop;

  select * into r from card_cycle_for_due_month(p_card, extract(year from m)::int, extract(month from m)::int);
  select * into prev from card_cycle_for_due_month(p_card,
    extract(year from m - interval '1 month')::int, extract(month from m - interval '1 month')::int);

  statement_date    := r.statement_date;
  original_due_date := r.original_due_date;
  due_date          := r.due_date;
  period_start      := prev.statement_date + 1;
end $$;

-- Döngünün ekstre satırını bulur, yoksa oluşturur.
create function ensure_statement(p_card uuid, p_date date, p_shift int default 0) returns uuid
language plpgsql as $$
declare cy record; sid uuid; bid uuid;
begin
  select * into cy from card_cycle_for_date(p_card, p_date, p_shift);
  select budget_id into bid from credit_cards where account_id = p_card;

  insert into card_statements (budget_id, card_account_id, period_start, statement_date, original_due_date, due_date)
  values (bid, p_card, cy.period_start, cy.statement_date, cy.original_due_date, cy.due_date)
  on conflict (card_account_id, statement_date) do update set due_date = excluded.due_date
  returning id into sid;
  return sid;
end $$;

-- Kart hesabına yazılan harcama / iadeyi doğru ekstreye bağlar.
create function transactions_assign_statement() returns trigger
language plpgsql as $$
begin
  if new.kind in ('expense', 'refund')
     and exists (select 1 from credit_cards where account_id = new.account_id) then
    new.statement_id := ensure_statement(new.account_id, new.occurred_on);
  end if;
  return new;
end $$;

create trigger transactions_statement before insert or update of occurred_on, account_id, kind
  on transactions for each row execute function transactions_assign_statement();

-- =====================================================================
-- TAKSİT ÜRETİMİ
-- total   : toplam / adet, kuruş farkı ilk taksite
-- monthly : her taksit aynı tutar, toplam = tutar × adet
-- each    : istemci taksitleri tek tek yazar; bu fonksiyon yalnızca
--           ekstre ve tarihleri yeniden atar
-- =====================================================================
create function generate_installments(p_plan uuid) returns void
language plpgsql as $$
declare p installment_plans; per numeric(14, 2); first_amt numeric(14, 2); i int; cy record; sid uuid;
begin
  select * into p from installment_plans where id = p_plan for update;
  if not found then raise exception 'plan bulunamadı: %', p_plan; end if;

  if p.entry_mode = 'total' then
    per := trunc(p.total_amount / p.installment_count, 2);
    first_amt := p.total_amount - per * (p.installment_count - 1);
  elsif p.entry_mode = 'monthly' then
    per := p.monthly_amount; first_amt := p.monthly_amount;
    update installment_plans set total_amount = p.monthly_amount * p.installment_count where id = p.id;
  end if;

  if p.entry_mode <> 'each' then
    delete from installments where plan_id = p.id and seq > p.installment_count;
  end if;

  for i in 1..p.installment_count loop
    select * into cy from card_cycle_for_date(p.card_account_id, p.purchase_date, p.defer_cycles + i - 1);
    sid := ensure_statement(p.card_account_id, p.purchase_date, p.defer_cycles + i - 1);

    if p.entry_mode = 'each' then
      update installments set statement_id = sid, due_date = cy.due_date
       where plan_id = p.id and seq = i;
    else
      insert into installments (budget_id, plan_id, seq, amount, statement_id, due_date)
      values (p.budget_id, p.id, i, case when i = 1 then first_amt else per end, sid, cy.due_date)
      on conflict (plan_id, seq) do update
        set amount = excluded.amount, statement_id = excluded.statement_id,
            due_date = excluded.due_date, updated_at = now();
    end if;
  end loop;
end $$;

-- Taksitli iade / iptal: kesilmemiş taksitler iptal edilir.
create function cancel_installment_plan(p_plan uuid, p_on date) returns void
language plpgsql as $$
begin
  update installment_plans set status = 'cancelled', cancelled_on = p_on where id = p_plan;
  update installments i set status = 'cancelled', updated_at = now()
    from card_statements s
   where i.plan_id = p_plan and s.id = i.statement_id and s.statement_date >= p_on;
end $$;

-- =====================================================================
-- TEKRARLAYAN KALEMLERİN TAHMİNİ VE ÜRETİMİ
-- =====================================================================
create function estimate_occurrence(p_item uuid, p_due date) returns numeric
language plpgsql stable as $$
declare it recurring_items; v numeric;
begin
  select * into it from recurring_items where id = p_item;
  if it.estimate_method in ('fixed', 'manual') then
    return it.amount;
  end if;

  if it.estimate_method = 'same_month_last_year' then
    select actual_amount into v from recurring_occurrences
     where item_id = p_item and actual_amount is not null
       and date_trunc('month', due_date) = date_trunc('month', p_due - interval '1 year');
    if v is not null then return v; end if;
  end if;

  select avg(actual_amount) into v from (
    select actual_amount from recurring_occurrences
     where item_id = p_item and actual_amount is not null and due_date < p_due
     order by due_date desc
     limit case when it.estimate_method = 'last' then 1 else 3 end) x;

  return round(coalesce(v, it.amount, 0), 2);
end $$;

-- Kalemin p_until tarihine kadarki tekrarlarını üretir / tahminlerini tazeler.
create function generate_occurrences(p_item uuid, p_until date) returns void
language plpgsql as $$
declare it recurring_items; cn char(2); m date; d date; last_month date; n int := 0; is_card boolean;
begin
  select * into it from recurring_items where id = p_item;
  select country into cn from budgets where id = it.budget_id;
  is_card := exists (select 1 from credit_cards where account_id = it.account_id);

  last_month := coalesce(it.end_date,
                         (date_trunc('month', it.start_date) + make_interval(months => coalesce(it.months_count, 1200) - 1))::date);
  m := date_trunc('month', it.start_date)::date;

  while m <= least(p_until, last_month) loop
    d := clamp_day(extract(year from m)::int, extract(month from m)::int, it.day_of_month);
    if d >= it.start_date or n = 0 then
      if it.shift_to_business_day then d := next_business_day(d, cn); end if;
      insert into recurring_occurrences (budget_id, item_id, due_date, expected_amount, statement_id)
      values (it.budget_id, it.id, d, estimate_occurrence(it.id, d),
              case when is_card then ensure_statement(it.account_id, d) end)
      on conflict (item_id, due_date) do update
        set expected_amount = excluded.expected_amount, updated_at = now()
        where recurring_occurrences.actual_amount is null;
      n := n + 1;
    end if;
    m := (m + interval '1 month')::date;
  end loop;
end $$;

-- =====================================================================
-- KATEGORİ TAHMİNİ (son 3 tam dönemin ortalaması)
-- Taksitler ve tekrarlayan kalemler hariç tutulur (projeksiyonda ayrı
-- satır olarak yer aldıkları için çift sayılmasınlar). Geçmiş 3 dönemden
-- azsa mevcut tam dönemlerin ortalaması alınır.
-- p_today: gelecek dönemler için ortalama, bugünün dönemine göre alınır
-- (henüz yaşanmamış dönemler ortalamayı sıfıra çekmesin diye).
-- =====================================================================
create function category_estimate(p_budget uuid, p_category uuid, p_period_start date,
                                  p_today date default current_date) returns numeric
language plpgsql stable as $$
declare b budgets; manual numeric; first_txn date; n int; spent numeric; ps date;
begin
  select amount into manual from category_estimates
   where budget_id = p_budget and category_id = p_category and period_start = p_period_start;
  if manual is not null then return manual; end if;

  select * into b from budgets where id = p_budget;
  select min(occurred_on) into first_txn from transactions
   where budget_id = p_budget and deleted_at is null;
  if first_txn is null then return 0; end if;

  -- geriye doğru en fazla 3 tam dönem, ilk işlemden öncesine gitmeden
  n := 0; spent := 0;
  ps := least(p_period_start, (budget_period(b.period_start_day, p_today)).period_start);
  for i in 1..3 loop
    ps := (budget_period(b.period_start_day, ps - 1)).period_start;
    exit when (budget_period(b.period_start_day, ps)).period_end < first_txn;
    n := n + 1;
    spent := spent + coalesce((
      select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
        from transactions t
       where t.budget_id = p_budget and t.category_id = p_category and t.deleted_at is null
         and t.kind in ('expense', 'refund') and t.occurrence_id is null
         and t.occurred_on between ps and (budget_period(b.period_start_day, ps)).period_end), 0);
  end loop;

  return case when n = 0 then 0 else round(spent / n, 2) end;
end $$;

-- =====================================================================
-- PROJEKSİYON: önümüzdeki N dönemin gelir / ödeme yükü dökümü
-- Nakit bakışı: karttan ödenen kalemler kartın son ödeme gününe yazılır.
-- =====================================================================
create function budget_projection(p_budget uuid, p_periods int default 6, p_today date default current_date)
returns table (period_start date, period_end date,
               income numeric, fixed numeric, variable numeric,
               installments numeric, estimated_spending numeric, net numeric)
language plpgsql stable as $$
declare b budgets; ps date; pe date; k int;
begin
  select * into b from budgets where id = p_budget;
  ps := (budget_period(b.period_start_day, p_today)).period_start;

  for k in 1..p_periods loop
    pe := (budget_period(b.period_start_day, ps)).period_end;
    period_start := ps; period_end := pe;

    -- tekrarlayan kalemler (karttan ödenenler kartın son ödeme gününe göre)
    select coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'income'), 0),
           coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'fixed_expense'), 0),
           coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'variable_expense'), 0)
      into income, fixed, variable
      from recurring_occurrences o
      join recurring_items ri on ri.id = o.item_id and ri.deleted_at is null
      left join card_statements s on s.id = o.statement_id
     where o.budget_id = p_budget and o.status <> 'skipped'
       and coalesce(s.due_date, o.due_date) between ps and pe;

    select coalesce(sum(i.amount), 0) into installments
      from installments i
     where i.budget_id = p_budget and i.status <> 'cancelled'
       and i.due_date between ps and pe;

    -- tahmini harcama: içinde bulunulan dönemde, gerçekleşen o ana kadar tahmini aşmışsa gerçekleşen
    select coalesce(sum(greatest(
             category_estimate(p_budget, c.id, ps, p_today),
             case when p_today between ps and pe then coalesce((
               select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                 from transactions t
                where t.category_id = c.id and t.deleted_at is null and t.occurrence_id is null
                  and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe), 0)
             else 0 end)), 0)
      into estimated_spending
      from categories c
     where c.budget_id = p_budget and c.kind = 'expense'
       and c.include_in_estimate and c.deleted_at is null;

    net := income - fixed - variable - installments - estimated_spending;
    return next;
    ps := pe + 1;
  end loop;
end $$;

-- Asgari ödeme oranı: kart > bütçe ayarı > ülke varsayılanı > %40
create function effective_min_payment_rate(p_card uuid) returns numeric
language sql stable as $$
  select coalesce(cc.min_payment_rate, b.min_payment_rate, cs.min_payment_rate, 0.40)
    from credit_cards cc
    join budgets b on b.id = cc.budget_id
    left join country_settings cs on cs.country = b.country
   where cc.account_id = p_card
$$;

-- Ekstre toplamları (tahmini): kesimi geçmiş peşin harcamalar + taksitler + karttaki faturalar
create view v_statement_totals with (security_invoker = true) as
select s.id as statement_id, s.budget_id, s.card_account_id, s.statement_date, s.due_date,
       coalesce(tx.total, 0)  as purchases,
       coalesce(ins.total, 0) as installments,
       coalesce(oc.total, 0)  as recurring,
       coalesce(s.imported_total, coalesce(tx.total, 0) + coalesce(ins.total, 0) + coalesce(oc.total, 0)) as total,
       round(coalesce(s.imported_total, coalesce(tx.total, 0) + coalesce(ins.total, 0) + coalesce(oc.total, 0))
             * effective_min_payment_rate(s.card_account_id), 2) as min_payment_estimate
  from card_statements s
  left join lateral (select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end) total
                       from transactions t
                      where t.statement_id = s.id and t.deleted_at is null and t.occurrence_id is null) tx on true
  left join lateral (select sum(i.amount) total from installments i
                      where i.statement_id = s.id and i.status <> 'cancelled') ins on true
  left join lateral (select sum(coalesce(o.actual_amount, o.expected_amount)) total from recurring_occurrences o
                      where o.statement_id = s.id and o.status <> 'skipped') oc on true;

-- =====================================================================
-- updated_at tetikleyicileri
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['profiles','budgets','accounts','credit_cards','categories','card_statements',
                           'installment_plans','installments','recurring_items','recurring_occurrences',
                           'statement_imports','transactions','category_estimates']
  loop
    execute format('create trigger %I_updated before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table profiles      enable row level security;
alter table subscriptions enable row level security;
alter table budgets       enable row level security;
alter table budget_members enable row level security;
alter table holidays      enable row level security;
alter table fx_rates      enable row level security;
alter table country_settings enable row level security;
alter table push_tokens   enable row level security;

create policy own_profile on profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy own_subscription_read on subscriptions for select using (user_id = auth.uid());
create policy own_tokens on push_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy read_holidays on holidays for select to authenticated using (true);
create policy read_fx on fx_rates for select to authenticated using (true);
create policy read_country_settings on country_settings for select to authenticated using (true);

create policy budgets_read   on budgets for select using (is_budget_member(id) or created_by = auth.uid());
create policy budgets_insert on budgets for insert with check (created_by = auth.uid());
create policy budgets_update on budgets for update using (can_edit_budget(id));
create policy budgets_delete on budgets for delete using (exists (
  select 1 from budget_members m where m.budget_id = id and m.user_id = auth.uid() and m.role = 'owner'));

create policy members_read  on budget_members for select using (is_budget_member(budget_id));
create policy members_write on budget_members for all using (exists (
  select 1 from budget_members m where m.budget_id = budget_members.budget_id
     and m.user_id = auth.uid() and m.role = 'owner'));

-- budget_id taşıyan tüm tablolar için aynı kural seti
do $$
declare t text;
begin
  foreach t in array array['accounts','credit_cards','categories','card_statements','installment_plans',
                           'installments','recurring_items','recurring_occurrences','statement_imports',
                           'import_rows','transactions','category_estimates']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I_read on %I for select using (is_budget_member(budget_id))', t, t);
    execute format('create policy %I_insert on %I for insert with check (can_edit_budget(budget_id))', t, t);
    execute format('create policy %I_update on %I for update using (can_edit_budget(budget_id)) with check (can_edit_budget(budget_id))', t, t);
    execute format('create policy %I_delete on %I for delete using (can_edit_budget(budget_id))', t, t);
  end loop;
end $$;
