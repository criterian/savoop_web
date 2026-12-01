-- Faz 4: vadeli hesaplar, döviz / altın / yatırım varlıkları, birikim hedefleri, net varlık.

-- ---------------------------------------------------------------------------
-- Vadeli hesaplar: accounts.kind = 'savings'
-- ---------------------------------------------------------------------------
alter table accounts
  add column deposit_rate       numeric(8, 6) check (deposit_rate between 0 and 5),       -- yıllık brüt faiz (0,45 = %45)
  add column deposit_start      date,
  add column deposit_end        date,
  add column withholding_rate   numeric(6, 4) not null default 0 check (withholding_rate between 0 and 1); -- stopaj

comment on column accounts.deposit_rate is 'vadeli hesapta yıllık brüt faiz oranı';
comment on column accounts.withholding_rate is 'vadeli hesapta faizden kesilen stopaj oranı';

-- Vade sonunda beklenen net faiz (basit faiz, gün / 365)
create function deposit_interest(p_balance numeric, p_rate numeric, p_start date, p_end date, p_withholding numeric)
returns numeric language sql immutable as $$
  select case when p_rate is null or p_start is null or p_end is null or p_end <= p_start or p_balance <= 0 then 0
              else round(p_balance * p_rate * (p_end - p_start) / 365.0 * (1 - coalesce(p_withholding, 0)), 2) end
$$;

create function check_deposit_terms(p_rate numeric, p_start date, p_end date, p_withholding numeric) returns void
language plpgsql immutable as $$
begin
  if p_rate is null or p_rate < 0 or p_rate > 5 then raise exception 'yıllık faiz oranı 0 ile 500 arasında olmalı'; end if;
  if p_start is null or p_end is null then raise exception 'başlangıç ve vade tarihi gerekli'; end if;
  if p_end <= p_start then raise exception 'vade tarihi başlangıçtan sonra olmalı'; end if;
  if coalesce(p_withholding, 0) < 0 or coalesce(p_withholding, 0) > 1 then raise exception 'stopaj oranı 0 ile 100 arasında olmalı'; end if;
end $$;

-- Vadeli hesap aç. Kaynak hesap verilirse para oradan aktarılır; verilmezse tutar açılış bakiyesi olur.
create function add_deposit(
  p_budget uuid, p_name text, p_amount numeric, p_rate numeric, p_start date, p_end date,
  p_withholding numeric default 0, p_from_account uuid default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hesap adı gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  perform check_deposit_terms(p_rate, p_start, p_end, p_withholding);
  if p_from_account is not null and not exists (
       select 1 from accounts where id = p_from_account and budget_id = p_budget and kind in ('bank', 'cash')) then
    raise exception 'kaynak hesap bu bütçenin nakit ya da vadesiz hesabı olmalı';
  end if;

  insert into accounts (budget_id, kind, name, opening_balance, deposit_rate, deposit_start, deposit_end,
                        withholding_rate, balance_checked_on, sort_order)
  values (p_budget, 'savings', trim(p_name), case when p_from_account is null then p_amount else 0 end,
          p_rate, p_start, p_end, coalesce(p_withholding, 0), current_date,
          (select coalesce(max(sort_order), 0) + 1 from accounts where budget_id = p_budget))
  returning id into v_id;

  if p_from_account is not null then
    perform add_transfer(p_from_account, v_id, p_amount, p_start, 'Vadeliye aktarım: ' || trim(p_name));
  end if;
  return v_id;
end $$;

create function update_deposit(
  p_account uuid, p_name text, p_rate numeric, p_start date, p_end date, p_withholding numeric default 0
) returns void
language plpgsql as $$
declare a accounts;
begin
  select * into a from accounts where id = p_account;
  if not found or a.kind <> 'savings' then raise exception 'vadeli hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hesap adı gerekli'; end if;
  perform check_deposit_terms(p_rate, p_start, p_end, p_withholding);
  update accounts set name = trim(p_name), deposit_rate = p_rate, deposit_start = p_start, deposit_end = p_end,
                      withholding_rate = coalesce(p_withholding, 0)
   where id = p_account;
end $$;

-- Vade sonu: net faiz hesaba gelir olarak işlenir. Sonra ya yeni vadeye yenilenir
-- ya da bakiyenin tamamı bir nakit / vadesiz hesaba aktarılıp vadeli hesap kapanır (arşivlenir).
create function mature_deposit(
  p_account uuid, p_interest numeric, p_on date default current_date,
  p_renew_until date default null, p_new_rate numeric default null, p_to_account uuid default null
) returns void
language plpgsql as $$
declare a accounts; v_balance numeric;
begin
  select * into a from accounts where id = p_account for update;
  if not found or a.kind <> 'savings' then raise exception 'vadeli hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_interest is null or p_interest < 0 then raise exception 'faiz tutarı sıfır ya da daha büyük olmalı'; end if;
  if (p_renew_until is null) = (p_to_account is null) then raise exception 'ya yeni vade tarihi ya da aktarılacak hesap seçilmeli'; end if;

  if p_interest > 0 then
    insert into transactions (budget_id, account_id, kind, occurred_on, amount, currency, amount_base, description, created_by)
    values (a.budget_id, a.id, 'income', p_on, p_interest, a.currency, p_interest, 'Vadeli faiz: ' || a.name, auth.uid());
  end if;

  if p_renew_until is not null then
    perform check_deposit_terms(coalesce(p_new_rate, a.deposit_rate), p_on, p_renew_until, a.withholding_rate);
    update accounts set deposit_start = p_on, deposit_end = p_renew_until, deposit_rate = coalesce(p_new_rate, deposit_rate)
     where id = a.id;
  else
    v_balance := account_balance(a.id, p_on);
    if v_balance > 0 then
      perform add_transfer(a.id, p_to_account, v_balance, p_on, 'Vadeli kapandı: ' || a.name);
    end if;
    update accounts set is_archived = true where id = a.id;
  end if;
end $$;

create function deposit_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, name text, balance numeric, deposit_rate numeric, deposit_start date, deposit_end date,
               withholding_rate numeric, expected_interest numeric, accrued_interest numeric, days_left int)
language sql stable as $$
  select a.id, a.name, b.bal, a.deposit_rate, a.deposit_start, a.deposit_end, a.withholding_rate,
         deposit_interest(b.bal, a.deposit_rate, a.deposit_start, a.deposit_end, a.withholding_rate),
         deposit_interest(b.bal, a.deposit_rate, a.deposit_start, least(p_today, a.deposit_end), a.withholding_rate),
         greatest(a.deposit_end - p_today, 0)
    from accounts a
    cross join lateral (select account_balance(a.id, p_today) as bal) b
   where a.budget_id = p_budget and a.kind = 'savings' and a.deleted_at is null and not a.is_archived
   order by a.deposit_end nulls last, a.sort_order
$$;

-- Transfer artık vadeli hesaba da yapılabilir (para yatırma / çekme)
create or replace function add_transfer(
  p_from uuid, p_to uuid, p_amount numeric, p_occurred_on date default current_date, p_description text default null
) returns uuid
language plpgsql as $$
declare f accounts; t accounts; v_id uuid;
begin
  select * into f from accounts where id = p_from;
  select * into t from accounts where id = p_to;
  if f.id is null or t.id is null then raise exception 'hesap bulunamadı'; end if;
  if f.budget_id <> t.budget_id then raise exception 'hesaplar aynı bütçede olmalı'; end if;
  if not can_edit_budget(f.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if f.id = t.id then raise exception 'gönderen ve alan hesap farklı olmalı'; end if;
  if f.kind not in ('bank', 'cash', 'savings') or t.kind not in ('bank', 'cash', 'savings') then
    raise exception 'transfer yalnızca nakit, vadesiz ve vadeli hesaplar arasında yapılır';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  insert into transactions (budget_id, account_id, counter_account_id, kind, occurred_on, amount, currency, amount_base,
                            description, created_by)
  values (f.budget_id, f.id, t.id, 'transfer', p_occurred_on, p_amount, f.currency, p_amount,
          coalesce(nullif(trim(p_description), ''), 'Transfer'), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Döviz, altın ve diğer varlıklar (fiyat elle güncellenir)
-- ---------------------------------------------------------------------------
create type holding_kind as enum ('fx', 'gold', 'stock', 'fund', 'crypto', 'other');

create table holdings (
  id          uuid primary key default gen_random_uuid(),
  budget_id   uuid not null references budgets (id) on delete cascade,
  kind        holding_kind not null,
  name        text not null check (trim(name) <> ''),           -- ör. Dolar, Gram altın, Çeyrek altın
  unit        text not null default 'adet',                     -- USD, gram, adet, pay
  quantity    numeric(18, 6) not null check (quantity >= 0),
  unit_price  numeric(16, 4) not null check (unit_price >= 0),  -- 1 birimin TL karşılığı
  price_on    date not null default current_date,
  cost_total  numeric(14, 2) check (cost_total >= 0),           -- toplam maliyet (isteğe bağlı)
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index holdings_budget on holdings (budget_id);
create trigger holdings_updated before update on holdings for each row execute function set_updated_at();

create function save_holding(
  p_budget uuid, p_kind holding_kind, p_name text, p_unit text, p_quantity numeric, p_unit_price numeric,
  p_price_on date default current_date, p_cost_total numeric default null, p_note text default null,
  p_holding uuid default null
) returns uuid
language plpgsql as $$
declare v_id uuid := p_holding;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'ad gerekli'; end if;
  if p_quantity is null or p_quantity < 0 then raise exception 'miktar sıfır ya da daha büyük olmalı'; end if;
  if p_unit_price is null or p_unit_price < 0 then raise exception 'birim fiyat sıfır ya da daha büyük olmalı'; end if;
  if p_holding is null then
    insert into holdings (budget_id, kind, name, unit, quantity, unit_price, price_on, cost_total, note)
    values (p_budget, p_kind, trim(p_name), coalesce(nullif(trim(p_unit), ''), 'adet'), p_quantity, p_unit_price,
            coalesce(p_price_on, current_date), p_cost_total, nullif(trim(p_note), ''))
    returning id into v_id;
  else
    update holdings
       set kind = p_kind, name = trim(p_name), unit = coalesce(nullif(trim(p_unit), ''), 'adet'), quantity = p_quantity,
           unit_price = p_unit_price, price_on = coalesce(p_price_on, current_date), cost_total = p_cost_total,
           note = nullif(trim(p_note), '')
     where id = p_holding and budget_id = p_budget;
    if not found then raise exception 'kayıt bulunamadı'; end if;
  end if;
  return v_id;
end $$;

-- Aynı birimdeki tüm varlıkların fiyatını birlikte güncelle (ör. bütün USD kayıtları)
create function set_holding_price(p_holding uuid, p_unit_price numeric, p_price_on date default current_date) returns void
language plpgsql as $$
declare h holdings;
begin
  select * into h from holdings where id = p_holding;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(h.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_unit_price is null or p_unit_price < 0 then raise exception 'birim fiyat sıfır ya da daha büyük olmalı'; end if;
  update holdings set unit_price = p_unit_price, price_on = coalesce(p_price_on, current_date)
   where budget_id = h.budget_id and kind = h.kind and lower(unit) = lower(h.unit)
     and (h.kind not in ('stock', 'fund', 'crypto', 'other') or id = h.id);
end $$;

-- ---------------------------------------------------------------------------
-- Birikim hedefleri
-- ---------------------------------------------------------------------------
create table savings_goals (
  id            uuid primary key default gen_random_uuid(),
  budget_id     uuid not null references budgets (id) on delete cascade,
  name          text not null check (trim(name) <> ''),
  target_amount numeric(14, 2) not null check (target_amount > 0),
  target_date   date,
  account_id    uuid references accounts (id) on delete set null,  -- ilerleme bu hesabın bakiyesinden
  saved_amount  numeric(14, 2) not null default 0 check (saved_amount >= 0),  -- hesap yoksa elle
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index savings_goals_budget on savings_goals (budget_id);
create trigger savings_goals_updated before update on savings_goals for each row execute function set_updated_at();

create function save_goal(
  p_budget uuid, p_name text, p_target numeric, p_target_date date default null, p_account uuid default null,
  p_saved numeric default 0, p_note text default null, p_goal uuid default null
) returns uuid
language plpgsql as $$
declare v_id uuid := p_goal;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hedefe bir ad gerekli'; end if;
  if p_target is null or p_target <= 0 then raise exception 'hedef tutar sıfırdan büyük olmalı'; end if;
  if coalesce(p_saved, 0) < 0 then raise exception 'biriken tutar sıfır ya da daha büyük olmalı'; end if;
  if p_account is not null and not exists (
       select 1 from accounts where id = p_account and budget_id = p_budget and kind in ('bank', 'cash', 'savings')) then
    raise exception 'hesap bu bütçeye ait değil';
  end if;
  if p_goal is null then
    insert into savings_goals (budget_id, name, target_amount, target_date, account_id, saved_amount, note)
    values (p_budget, trim(p_name), p_target, p_target_date, p_account, coalesce(p_saved, 0), nullif(trim(p_note), ''))
    returning id into v_id;
  else
    update savings_goals
       set name = trim(p_name), target_amount = p_target, target_date = p_target_date, account_id = p_account,
           saved_amount = coalesce(p_saved, 0), note = nullif(trim(p_note), '')
     where id = p_goal and budget_id = p_budget;
    if not found then raise exception 'kayıt bulunamadı'; end if;
  end if;
  return v_id;
end $$;

create function goal_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, name text, target_amount numeric, target_date date, account_id uuid, account_name text,
               saved_amount numeric, current_amount numeric, months_left int, monthly_needed numeric, note text)
language sql stable as $$
  select g.id, g.name, g.target_amount, g.target_date, g.account_id, a.name, g.saved_amount, c.cur, m.months,
         case when g.target_date is null or c.cur >= g.target_amount then null
              else round((g.target_amount - c.cur) / greatest(m.months, 1), 2) end,
         g.note
    from savings_goals g
    left join accounts a on a.id = g.account_id
    cross join lateral (select case when g.account_id is not null then greatest(account_balance(g.account_id, p_today), 0)
                                    else g.saved_amount end as cur) c
    cross join lateral (select case when g.target_date is null then null
                                    else greatest(((extract(year from age(g.target_date, p_today)) * 12
                                                   + extract(month from age(g.target_date, p_today))))::int, 0) end as months) m
   where g.budget_id = p_budget
   order by g.target_date nulls last, g.created_at
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['holdings', 'savings_goals'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I_read on %I for select using (is_budget_member(budget_id))', t, t);
    execute format('create policy %I_insert on %I for insert with check (can_edit_budget(budget_id))', t, t);
    execute format('create policy %I_update on %I for update using (can_edit_budget(budget_id)) with check (can_edit_budget(budget_id))', t, t);
    execute format('create policy %I_delete on %I for delete using (can_edit_budget(budget_id))', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Net varlık parçaları (kredilerin kalan anaparası uygulamada hesaplanır)
-- ---------------------------------------------------------------------------
create function net_worth_parts(p_budget uuid, p_today date default current_date)
returns table (part text, amount numeric)
language sql stable as $$
  select 'liquid', coalesce(sum(account_balance(a.id, p_today)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
  union all
  select 'deposits', coalesce(sum(account_balance(a.id, p_today)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind = 'savings' and a.deleted_at is null and not a.is_archived
  union all
  select 'holdings', coalesce(sum(round(h.quantity * h.unit_price, 2)), 0) from holdings h where h.budget_id = p_budget
  union all
  select 'receivables', coalesce(sum(v.remaining), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'lent'
  union all
  -- kart borcu: kesilmiş ekstrelerin kalanı + henüz kesilmemiş ekstrelerdeki harcama ve taksitler
  -- (gelecekteki düzenli ödemeler henüz borç değildir)
  select 'cards', -coalesce(sum(case when t.statement_date <= p_today then t.remaining
                                     else greatest(t.purchases + t.installments - t.paid, 0) end), 0)
    from v_statement_totals t join card_statements s on s.id = t.statement_id
   where t.budget_id = p_budget and s.status <> 'paid'
  union all
  select 'payables', -coalesce(sum(v.remaining), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed'
$$;

-- ---------------------------------------------------------------------------
-- Yaklaşanlar ve hatırlatmalar: vadeli hesap vade sonu
-- ---------------------------------------------------------------------------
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
  select d.due_date, case d.direction when 'borrowed' then 'debt_out' else 'debt_in' end,
         case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end,
         null, v.remaining, null, false
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days
  union all
  -- beklenen tek seferlik giderler
  select p.due_date, 'planned', p.name, acc.name, p.amount, null, false
    from planned_items p
    left join accounts acc on acc.id = p.account_id
   where p.budget_id = p_budget and p.kind = 'expense' and p.transaction_id is null and p.certainty = 'expected'
     and p.due_date between p_from and p_from + p_days
  union all
  -- vadeli hesap vade sonu (bakiye + beklenen net faiz)
  select o.deposit_end, 'deposit_due', o.name, o.name, o.balance + o.expected_interest, null, true
    from deposit_overview(p_budget, p_from) o
   where o.deposit_end between p_from and p_from + p_days
   order by 1, 2
$$;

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
             when i.kind = 'deposit_due' then i.title || ' · vadeli hesabın vadesi ' || case i.off when 0 then 'bugün' when 1 then 'yarın' else i.off || ' gün sonra' end
             when i.kind in ('debt_in', 'debt_out') then i.title || ' · vade ' || case i.off when 0 then 'bugün' when 1 then 'yarın' else i.off || ' gün sonra' end
             else i.title || ' · ödeme ' || case i.off when 0 then 'bugün' when 1 then 'yarın' else i.off || ' gün sonra' end
           end as title,
           case
             when i.kind = 'card_statement' then
               case when coalesce(i.amount, 0) > 0 then 'Ekstre tahmini ' || tr_money(i.amount) || '.' else 'Bu dönemin ekstresi bugün kesiliyor.' end
             when i.kind = 'card_due' then
               'Ekstre ' || case when coalesce(i.amount, 0) > 0 then case when i.is_estimate then '~' else '' end || tr_money(i.amount) else 'tutarı' end
               || '. Ödedikten sonra Savoop''ta ödendi olarak işaretle.'
             when i.kind = 'deposit_due' then 'Yaklaşık ' || tr_money(i.amount) || '. Faizi işleyip yenile ya da vadesize aktar.'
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

notify pgrst, 'reload schema';
