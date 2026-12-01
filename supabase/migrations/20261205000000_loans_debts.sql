-- Faz 2: krediler ve kişisel borç / alacak.
--
-- Kredi: aylık taksitleri bir "sabit gider" düzenli kalemi olarak tutulur (son ödeme iş gününe kayar);
-- böylece projeksiyon, nakit akışı, yaklaşan ödemeler, bildirimler ve "ödendi" işaretleme hazır çalışır.
-- loans tablosu kredinin bilgisini (çekilen tutar, faiz, vade, banka) taşır.
-- Kişisel borç/alacak: kişi, yön, tutar, vade ve parça parça geri ödemeler; hesap seçilirse bakiyeye yansır.

create type loan_kind as enum ('consumer', 'vehicle', 'mortgage', 'other');
create type debt_direction as enum ('lent', 'borrowed');   -- lent: ben verdim (alacak) · borrowed: ben aldım (borç)

create table loans (
  id                 uuid primary key default gen_random_uuid(),
  budget_id          uuid not null references budgets (id) on delete cascade,
  recurring_item_id  uuid not null unique references recurring_items (id) on delete cascade,
  name               text not null,
  lender             text,
  kind               loan_kind not null default 'consumer',
  principal          numeric(14, 2) not null check (principal > 0),
  monthly_rate       numeric(8, 6) check (monthly_rate between 0 and 1),   -- vergiler dahil aylık faiz (bilinmiyorsa null)
  term_count         smallint not null check (term_count between 1 and 480),
  payment            numeric(14, 2) not null check (payment > 0),
  first_due          date not null,
  paid_before        smallint not null default 0,  -- eklenmeden önce ödenmiş taksit sayısı
  closed_on          date,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index on loans (budget_id);

create table personal_debts (
  id          uuid primary key default gen_random_uuid(),
  budget_id   uuid not null references budgets (id) on delete cascade,
  person      text not null,
  direction   debt_direction not null,
  amount      numeric(14, 2) not null check (amount > 0),
  issued_on   date not null default current_date,
  due_date    date,
  account_id  uuid references accounts (id) on delete set null,  -- para bu hesaptan çıktı / bu hesaba girdi (isteğe bağlı)
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index on personal_debts (budget_id);

create table debt_payments (
  id          uuid primary key default gen_random_uuid(),
  budget_id   uuid not null references budgets (id) on delete cascade,
  debt_id     uuid not null references personal_debts (id) on delete cascade,
  amount      numeric(14, 2) not null check (amount > 0),
  paid_on     date not null default current_date,
  account_id  uuid references accounts (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index on debt_payments (debt_id);

do $$
declare t text;
begin
  foreach t in array array['loans', 'personal_debts', 'debt_payments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I_read on %I for select using (is_budget_member(budget_id))', t, t);
    execute format('create policy %I_insert on %I for insert with check (can_edit_budget(budget_id))', t, t);
    execute format('create policy %I_update on %I for update using (can_edit_budget(budget_id)) with check (can_edit_budget(budget_id))', t, t);
    execute format('create policy %I_delete on %I for delete using (can_edit_budget(budget_id))', t, t);
  end loop;
end $$;
create trigger loans_updated before update on loans for each row execute function set_updated_at();
create trigger personal_debts_updated before update on personal_debts for each row execute function set_updated_at();

create view v_debt_balances with (security_invoker = true) as
select d.id as debt_id, d.budget_id,
       coalesce((select sum(p.amount) from debt_payments p where p.debt_id = d.id), 0) as paid,
       greatest(d.amount - coalesce((select sum(p.amount) from debt_payments p where p.debt_id = d.id), 0), 0) as remaining
  from personal_debts d;

-- ---------------------------------------------------------------- krediler

create or replace function add_loan(
  p_budget uuid, p_name text, p_principal numeric, p_payment numeric, p_term int, p_first_due date,
  p_monthly_rate numeric default null, p_lender text default null, p_kind loan_kind default 'consumer',
  p_account uuid default null
) returns uuid
language plpgsql as $$
declare v_item uuid; v_id uuid; v_before int;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'kredi adı gerekli'; end if;
  if p_principal is null or p_principal <= 0 then raise exception 'çekilen tutar sıfırdan büyük olmalı'; end if;
  if p_payment is null or p_payment <= 0 then raise exception 'taksit tutarı sıfırdan büyük olmalı'; end if;
  if p_term is null or p_term < 1 then raise exception 'vade en az 1 ay olmalı'; end if;
  if p_account is not null and not exists (
       select 1 from accounts where id = p_account and budget_id = p_budget and kind in ('bank', 'cash')) then
    raise exception 'taksit bir nakit ya da vadesiz hesaptan ödenmeli';
  end if;

  -- Eklenmeden önce vadesi geçmiş taksitler ödenmiş sayılır ve tekrar olarak üretilmez
  select count(*) into v_before
    from generate_series(0, p_term - 1) k
   where clamp_day(extract(year from (p_first_due + make_interval(months => k)))::int,
                   extract(month from (p_first_due + make_interval(months => k)))::int,
                   extract(day from p_first_due)::int) < current_date;

  insert into recurring_items (budget_id, kind, name, amount, estimate_method, day_of_month, start_date,
                               months_count, account_id, shift_to_business_day)
  values (p_budget, 'fixed_expense', trim(p_name), p_payment, 'fixed', extract(day from p_first_due)::int, p_first_due,
          p_term, p_account, true)
  returning id into v_item;
  perform generate_occurrences(v_item, (p_first_due + make_interval(months => p_term))::date, current_date);

  insert into loans (budget_id, recurring_item_id, name, lender, kind, principal, monthly_rate, term_count, payment,
                     first_due, paid_before)
  values (p_budget, v_item, trim(p_name), nullif(trim(p_lender), ''), p_kind, p_principal, p_monthly_rate, p_term,
          p_payment, p_first_due, v_before)
  returning id into v_id;
  return v_id;
end $$;

-- Ad, banka, tür, faiz, taksit tutarı ve ödeme hesabı değişebilir. Vade ve başlangıç için kredi yeniden eklenir.
create or replace function update_loan(
  p_loan uuid, p_name text, p_payment numeric, p_monthly_rate numeric default null, p_lender text default null,
  p_kind loan_kind default 'consumer', p_account uuid default null, p_principal numeric default null
) returns void
language plpgsql as $$
declare l loans; it recurring_items;
begin
  select * into l from loans where id = p_loan;
  if not found then raise exception 'kredi bulunamadı'; end if;
  if not can_edit_budget(l.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  select * into it from recurring_items where id = l.recurring_item_id;
  perform update_recurring(l.recurring_item_id, p_name, p_payment, it.day_of_month, it.months_count, p_account);
  update loans
     set name = trim(p_name), payment = p_payment, monthly_rate = p_monthly_rate, lender = nullif(trim(p_lender), ''),
         kind = p_kind, principal = coalesce(p_principal, principal)
   where id = p_loan;
end $$;

-- Erken kapama: p_on ve sonrasındaki planlı taksitler silinir, kapama tutarı hesaptan tek ödeme olarak düşer
create or replace function close_loan(p_loan uuid, p_on date, p_amount numeric, p_account uuid default null) returns void
language plpgsql as $$
declare l loans; v_account uuid;
begin
  select * into l from loans where id = p_loan;
  if not found then raise exception 'kredi bulunamadı'; end if;
  if not can_edit_budget(l.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'kapama tutarı sıfırdan büyük olmalı'; end if;
  delete from recurring_occurrences
   where item_id = l.recurring_item_id and due_date >= p_on and status = 'planned' and actual_amount is null;
  update recurring_items set end_date = p_on - 1 where id = l.recurring_item_id;
  v_account := coalesce(p_account, (select account_id from recurring_items where id = l.recurring_item_id),
                        default_cash_account(l.budget_id));
  insert into transactions (budget_id, account_id, kind, occurred_on, amount, currency, amount_base, description, created_by)
  values (l.budget_id, v_account, 'expense', p_on, p_amount, 'TRY', p_amount, 'Kredi kapama: ' || l.name, auth.uid());
  update loans set closed_on = p_on where id = p_loan;
end $$;

create or replace function loan_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, name text, lender text, kind loan_kind, principal numeric, monthly_rate numeric,
               term_count smallint, payment numeric, first_due date, paid_count int, next_due date,
               account_id uuid, account_name text, closed_on date)
language sql stable as $$
  select l.id, l.name, l.lender, l.kind, l.principal, l.monthly_rate, l.term_count, l.payment, l.first_due,
         l.paid_before + (select count(*)::int from recurring_occurrences o
                           where o.item_id = l.recurring_item_id and (o.status = 'paid' or o.due_date < p_today)),
         (select min(o.due_date) from recurring_occurrences o
           where o.item_id = l.recurring_item_id and o.status = 'planned' and o.due_date >= p_today),
         i.account_id, a.name, l.closed_on
    from loans l
    join recurring_items i on i.id = l.recurring_item_id
    left join accounts a on a.id = i.account_id
   where l.budget_id = p_budget
   order by l.closed_on nulls first, l.first_due
$$;

-- ---------------------------------------------------------------- kişisel borç / alacak

create or replace function add_debt(
  p_budget uuid, p_person text, p_direction debt_direction, p_amount numeric,
  p_issued_on date default current_date, p_due_date date default null, p_account uuid default null, p_note text default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_person), '') = '' then raise exception 'kişi adı gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  if p_account is not null and not exists (
       select 1 from accounts where id = p_account and budget_id = p_budget and kind in ('bank', 'cash')) then
    raise exception 'hesap bir nakit ya da vadesiz hesap olmalı';
  end if;
  insert into personal_debts (budget_id, person, direction, amount, issued_on, due_date, account_id, note)
  values (p_budget, trim(p_person), p_direction, p_amount, p_issued_on, p_due_date, p_account, nullif(trim(p_note), ''))
  returning id into v_id;
  return v_id;
end $$;

create or replace function update_debt(
  p_debt uuid, p_person text, p_amount numeric, p_issued_on date, p_due_date date default null,
  p_account uuid default null, p_note text default null
) returns void
language plpgsql as $$
declare d personal_debts;
begin
  select * into d from personal_debts where id = p_debt;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(d.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_person), '') = '' then raise exception 'kişi adı gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  update personal_debts
     set person = trim(p_person), amount = p_amount, issued_on = p_issued_on, due_date = p_due_date,
         account_id = p_account, note = nullif(trim(p_note), '')
   where id = p_debt;
end $$;

-- Geri ödeme / tahsilat (kısmi olabilir). Kalandan fazlası girilemez.
create or replace function add_debt_payment(p_debt uuid, p_amount numeric, p_paid_on date default current_date, p_account uuid default null)
returns uuid
language plpgsql as $$
declare d personal_debts; v_remaining numeric; v_id uuid;
begin
  select * into d from personal_debts where id = p_debt;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(d.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  select remaining into v_remaining from v_debt_balances where debt_id = p_debt;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  if p_amount > v_remaining + 0.005 then raise exception 'tutar kalan borçtan fazla olamaz'; end if;
  insert into debt_payments (budget_id, debt_id, amount, paid_on, account_id)
  values (d.budget_id, p_debt, p_amount, p_paid_on, coalesce(p_account, d.account_id))
  returning id into v_id;
  return v_id;
end $$;

create or replace function debt_overview(p_budget uuid)
returns table (id uuid, person text, direction debt_direction, amount numeric, paid numeric, remaining numeric,
               issued_on date, due_date date, account_id uuid, account_name text, note text, last_paid_on date)
language sql stable as $$
  select d.id, d.person, d.direction, d.amount, v.paid, v.remaining, d.issued_on, d.due_date, d.account_id, a.name, d.note,
         (select max(p.paid_on) from debt_payments p where p.debt_id = d.id)
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
    left join accounts a on a.id = d.account_id
   where d.budget_id = p_budget
   order by v.remaining = 0, d.due_date nulls last, d.issued_on desc
$$;

-- ---------------------------------------------------------------- bakiye ve nakit akışı

-- Hesap bakiyesine kişisel borç/alacak hareketleri eklendi
create or replace function account_balance(p_account uuid, p_as_of date default current_date) returns numeric
language sql stable as $$
  with a as (select * from accounts where id = p_account),
       d as (select find_default_cash_account(a.budget_id) as id from a)
  select a.opening_balance
       + coalesce((select sum(case t.kind when 'income' then t.amount_base when 'refund' then t.amount_base
                                          when 'expense' then -t.amount_base when 'card_payment' then -t.amount_base
                                          when 'transfer' then -t.amount_base else 0 end)
                     from transactions t
                    where t.account_id = a.id and t.deleted_at is null and t.occurred_on <= p_as_of), 0)
       + coalesce((select sum(t.amount_base) from transactions t
                    where t.counter_account_id = a.id and t.kind = 'transfer' and t.deleted_at is null
                      and t.occurred_on <= p_as_of), 0)
       + coalesce((select sum(case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount))
                     from recurring_occurrences o
                     join recurring_items i on i.id = o.item_id and i.deleted_at is null
                    where o.status = 'paid' and o.statement_id is null and o.due_date <= p_as_of
                      and coalesce(i.account_id, (select id from d)) = a.id), 0)
       -- borç verdim: hesaptan çıktı (−) · borç aldım: hesaba girdi (+)
       + coalesce((select sum(case pd.direction when 'borrowed' then pd.amount else -pd.amount end)
                     from personal_debts pd where pd.account_id = a.id and pd.issued_on <= p_as_of), 0)
       -- geri ödeme: alacak tahsil edildi (+) · borç ödendi (−)
       + coalesce((select sum(case pd.direction when 'lent' then dp.amount else -dp.amount end)
                     from debt_payments dp join personal_debts pd on pd.id = dp.debt_id
                    where dp.account_id = a.id and dp.paid_on <= p_as_of), 0)
    from a
$$;

create or replace function cash_flow(p_budget uuid, p_from date default current_date, p_days int default 45)
returns table (day date, kind text, title text, amount numeric, balance numeric)
language sql stable as $$
  with start as (
    select coalesce(sum(account_balance(a.id, p_from - 1)), 0) as bal
      from accounts a
     where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
  ),
  ev as (
    select o.due_date as day, i.kind::text as kind, i.name as title,
           case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount) as amount
      from recurring_occurrences o
      join recurring_items i on i.id = o.item_id and i.deleted_at is null
     where o.budget_id = p_budget and o.status in ('planned', 'paid') and o.statement_id is null
       and o.due_date between p_from and p_from + p_days
    union all
    select s.due_date, 'card_due', a.name, -t.remaining
      from card_statements s
      join accounts a on a.id = s.card_account_id
      join v_statement_totals t on t.statement_id = s.id
     where s.budget_id = p_budget and s.status <> 'paid' and t.remaining > 0
       and s.due_date between p_from and p_from + p_days
    union all
    select t.occurred_on, t.kind::text, coalesce(t.description, 'İşlem'),
           case t.kind when 'income' then t.amount_base when 'refund' then t.amount_base
                       when 'expense' then -t.amount_base when 'card_payment' then -t.amount_base else 0 end
      from transactions t
      join accounts a on a.id = t.account_id and a.kind in ('bank', 'cash')
     where t.budget_id = p_budget and t.deleted_at is null and t.kind <> 'transfer'
       and t.occurred_on between p_from and p_from + p_days
    union all
    -- vadesi gelen kişisel borç (çıkış) ve alacak (giriş), kalan tutar
    select d.due_date, case d.direction when 'borrowed' then 'debt_out' else 'debt_in' end,
           case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end,
           case d.direction when 'borrowed' then -v.remaining else v.remaining end
      from personal_debts d join v_debt_balances v on v.debt_id = d.id
     where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days    union all
    -- bu aralıkta verilen / alınan borç (hesaba yansıyorsa)
    select d.issued_on, 'debt_issue',
           case d.direction when 'borrowed' then d.person || ' · alınan borç' else d.person || ' · verilen borç' end,
           case d.direction when 'borrowed' then d.amount else -d.amount end
      from personal_debts d
     where d.budget_id = p_budget and d.account_id is not null and d.issued_on between p_from and p_from + p_days
    union all
    -- bu aralıkta yapılan tahsilat / geri ödeme (hesaba yansıyorsa)
    select p.paid_on, 'debt_payment',
           case d.direction when 'lent' then d.person || ' · tahsilat' else d.person || ' · geri ödeme' end,
           case d.direction when 'lent' then p.amount else -p.amount end
      from debt_payments p join personal_debts d on d.id = p.debt_id
     where p.budget_id = p_budget and p.account_id is not null and p.paid_on between p_from and p_from + p_days
  )
  select ev.day, ev.kind, ev.title, round(ev.amount, 2),
         round((select bal from start) + sum(ev.amount) over (order by ev.day, ev.amount desc, ev.title
                                                              rows between unbounded preceding and current row), 2)
    from ev
   where ev.amount <> 0
   order by ev.day, ev.amount desc, ev.title
$$;

-- Yaklaşan ödemelere vadesi olan kişisel borç ve alacaklar eklendi
create or replace function upcoming_payments(p_budget uuid, p_from date default current_date, p_days int default 30)
returns table (due_date date, kind text, title text, account_name text, amount numeric,
               original_due_date date, is_estimate boolean)
language sql stable as $$
  select s.due_date, 'card_due', a.name, a.name, t.remaining, s.original_due_date, s.imported_total is null
    from card_statements s
    join accounts a on a.id = s.card_account_id
    join v_statement_totals t on t.statement_id = s.id
   where s.budget_id = p_budget and s.status <> 'paid'
     and s.due_date between p_from and p_from + p_days and t.remaining > 0
  union all
  select s.statement_date, 'card_statement', a.name, a.name, t.total, null, true
    from card_statements s
    join accounts a on a.id = s.card_account_id
    join v_statement_totals t on t.statement_id = s.id
   where s.budget_id = p_budget and s.status = 'open'
     and s.statement_date between p_from and p_from + p_days
  union all
  select o.due_date, i.kind::text, i.name, acc.name, coalesce(o.actual_amount, o.expected_amount), null,
         o.actual_amount is null and i.estimate_method <> 'fixed'
    from recurring_occurrences o
    join recurring_items i on i.id = o.item_id
    left join accounts acc on acc.id = i.account_id
   where o.budget_id = p_budget and o.statement_id is null and o.status = 'planned'
     and i.kind <> 'income' and i.deleted_at is null
     and o.due_date between p_from and p_from + p_days
  union all
  -- kişisel borç (ödenecek) ve alacak (tahsil edilecek), vadesi olanlar
  select d.due_date, case d.direction when 'borrowed' then 'debt_out' else 'debt_in' end,
         case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end,
         null, v.remaining, null, false
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days
   order by 1, 2
$$;

-- Push hatırlatmalarında borç / alacak metinleri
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
             when i.kind in ('debt_in', 'debt_out') then i.title || ' · vade ' || case i.off when 0 then 'bugün' when 1 then 'yarın' else i.off || ' gün sonra' end
             else i.title || ' · ödeme ' || case i.off when 0 then 'bugün' when 1 then 'yarın' else i.off || ' gün sonra' end
           end as title,
           case
             when i.kind = 'card_statement' then
               case when coalesce(i.amount, 0) > 0 then 'Ekstre tahmini ' || tr_money(i.amount) || '.' else 'Bu dönemin ekstresi bugün kesiliyor.' end
             when i.kind = 'card_due' then
               'Ekstre ' || case when coalesce(i.amount, 0) > 0 then case when i.is_estimate then '~' else '' end || tr_money(i.amount) else 'tutarı' end
               || '. Ödedikten sonra Savoop''ta ödendi olarak işaretle.'
             when i.kind = 'debt_in' then 'Tahsil edilecek ' || tr_money(i.amount) || '. Gelince Savoop''ta işaretle.'
             when i.kind = 'debt_out' then 'Ödenecek ' || tr_money(i.amount) || '. Ödeyince Savoop''ta işaretle.'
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

-- Tahmin tazeleme yalnızca mevcut ilk tekrardan itibaren çalışır (önceden ödenmiş kredi taksitleri
-- gibi bilerek üretilmemiş geçmiş aylar geri gelmesin)
create or replace function refresh_item_estimates(p_item uuid) returns void
language plpgsql as $$
declare v_from date; v_until date;
begin
  select min(due_date), max(due_date) into v_from, v_until from recurring_occurrences where item_id = p_item;
  if v_until is not null then perform generate_occurrences(p_item, v_until, v_from); end if;
end $$;
