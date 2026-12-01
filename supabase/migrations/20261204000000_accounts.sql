-- Faz 1: nakit ve vadesiz hesaplar, KMH, transfer, bakiye düzeltme, günlük nakit akışı.
--
-- Bakiye = açılış bakiyesi + hesaptaki işlemler + o hesaptan ödenen / o hesaba gelen düzenli kalemler.
-- Hesabı boş (null) olan düzenli kalemler ve işlemler bütçenin varsayılan banka/nakit hesabına sayılır.

alter table accounts
  add column if not exists overdraft_limit numeric(14, 2) not null default 0 check (overdraft_limit >= 0), -- KMH limiti
  add column if not exists overdraft_rate  numeric(6, 4) check (overdraft_rate between 0 and 1),            -- KMH aylık faizi (bilgi)
  add column if not exists balance_checked_on date;                                                          -- son "bakiyeyi güncelle"

-- Varsayılan hesap: ilk vadesiz/nakit hesap (sıra, oluşturma). Yoksa "Banka / nakit" açılır.
create or replace function default_cash_account(p_budget uuid) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from accounts
   where budget_id = p_budget and kind in ('bank', 'cash') and deleted_at is null and not is_archived
   order by sort_order, created_at limit 1;
  if v_id is null then
    insert into accounts (budget_id, kind, name, sort_order) values (p_budget, 'bank', 'Banka / nakit', 0)
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- Varsayılanı oluşturmadan bulur (okuma fonksiyonlarında kullanılır)
create or replace function find_default_cash_account(p_budget uuid) returns uuid
language sql stable as $$
  select id from accounts
   where budget_id = p_budget and kind in ('bank', 'cash') and deleted_at is null and not is_archived
   order by sort_order, created_at limit 1
$$;

-- Bir hesabın p_as_of günü sonundaki bakiyesi (kredi kartı için anlamlı değil; ekstreler ayrı)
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
    from a
$$;

-- Hesap listesi
create or replace function account_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, kind account_kind, name text, currency char(3), balance numeric,
               overdraft_limit numeric, overdraft_rate numeric, balance_checked_on date, is_default boolean)
language sql stable as $$
  select a.id, a.kind, a.name, a.currency, account_balance(a.id, p_today), a.overdraft_limit, a.overdraft_rate,
         a.balance_checked_on, a.id = find_default_cash_account(p_budget)
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
   order by a.sort_order, a.created_at
$$;

create or replace function add_account(
  p_budget uuid, p_kind account_kind, p_name text, p_balance numeric default 0,
  p_overdraft_limit numeric default 0, p_overdraft_rate numeric default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_kind not in ('bank', 'cash') then raise exception 'hesap türü nakit ya da vadesiz olmalı'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hesap adı gerekli'; end if;
  insert into accounts (budget_id, kind, name, opening_balance, overdraft_limit, overdraft_rate, balance_checked_on, sort_order)
  values (p_budget, p_kind, trim(p_name), coalesce(p_balance, 0),
          case when p_kind = 'bank' then coalesce(p_overdraft_limit, 0) else 0 end,
          case when p_kind = 'bank' then p_overdraft_rate end, current_date,
          (select coalesce(max(sort_order), 0) + 1 from accounts where budget_id = p_budget))
  returning id into v_id;
  return v_id;
end $$;

create or replace function update_account(
  p_account uuid, p_name text, p_overdraft_limit numeric default 0, p_overdraft_rate numeric default null
) returns void
language plpgsql as $$
declare a accounts;
begin
  select * into a from accounts where id = p_account;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if a.kind not in ('bank', 'cash') then raise exception 'bu hesap buradan düzenlenemez'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hesap adı gerekli'; end if;
  update accounts
     set name = trim(p_name),
         overdraft_limit = case when kind = 'bank' then coalesce(p_overdraft_limit, 0) else 0 end,
         overdraft_rate = case when kind = 'bank' then p_overdraft_rate end
   where id = p_account;
end $$;

-- "Bakiyeyi güncelle": bankadaki gerçek bakiyeye eşitlemek için açılış bakiyesi kaydırılır
create or replace function set_account_balance(p_account uuid, p_balance numeric) returns void
language plpgsql as $$
declare a accounts;
begin
  select * into a from accounts where id = p_account;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if a.kind not in ('bank', 'cash') then raise exception 'bu hesabın bakiyesi buradan güncellenemez'; end if;
  update accounts
     set opening_balance = opening_balance + (p_balance - account_balance(p_account, current_date)),
         balance_checked_on = current_date
   where id = p_account;
end $$;

-- Hesaplar arası transfer (nakit / vadesiz). Karta para aktarmak ekstre ödemesidir (pay_statement).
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
  if f.kind not in ('bank', 'cash') or t.kind not in ('bank', 'cash') then
    raise exception 'transfer yalnızca nakit ve vadesiz hesaplar arasında yapılır';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  insert into transactions (budget_id, account_id, counter_account_id, kind, occurred_on, amount, currency, amount_base,
                            description, created_by)
  values (f.budget_id, f.id, t.id, 'transfer', p_occurred_on, p_amount, f.currency, p_amount,
          coalesce(nullif(trim(p_description), ''), 'Transfer'), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Gelir artık bir vadesiz/nakit hesaba yatabilir (kredi kartına olamaz)
create or replace function add_recurring(
  p_budget uuid, p_kind recurring_kind, p_name text, p_amount numeric, p_day_of_month int,
  p_start_date date default current_date, p_months_count int default null,
  p_account uuid default null, p_category uuid default null,
  p_shift_to_business_day boolean default false
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'ad gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  if p_account is not null and not exists (select 1 from accounts where id = p_account and budget_id = p_budget) then
    raise exception 'hesap bu bütçeye ait değil';
  end if;
  if p_kind = 'income' and exists (select 1 from credit_cards where account_id = p_account) then
    raise exception 'gelir kredi kartına yatamaz; bir vadesiz ya da nakit hesap seç';
  end if;

  if clamp_day(extract(year from p_start_date)::int, extract(month from p_start_date)::int, p_day_of_month) < p_start_date then
    p_start_date := (date_trunc('month', p_start_date) + interval '1 month')::date;
  end if;

  insert into recurring_items (budget_id, kind, name, amount, estimate_method, day_of_month, start_date,
                               months_count, account_id, category_id, shift_to_business_day)
  values (p_budget, p_kind, trim(p_name), p_amount,
          case when p_kind = 'variable_expense' then 'avg3'::estimate_method else 'fixed' end,
          p_day_of_month, p_start_date, p_months_count, p_account, p_category, p_shift_to_business_day)
  returning id into v_id;

  perform generate_occurrences(v_id, (p_start_date + interval '12 months')::date);
  return v_id;
end $$;

create or replace function update_recurring(
  p_item uuid, p_name text, p_amount numeric, p_day_of_month int,
  p_months_count int default null, p_account uuid default null
) returns void
language plpgsql as $$
declare it recurring_items; v_until date;
begin
  select * into it from recurring_items where id = p_item;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(it.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'ad gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  if p_account is not null and not exists (select 1 from accounts where id = p_account and budget_id = it.budget_id) then
    raise exception 'hesap bu bütçeye ait değil';
  end if;
  if it.kind = 'income' and exists (select 1 from credit_cards where account_id = p_account) then
    raise exception 'gelir kredi kartına yatamaz; bir vadesiz ya da nakit hesap seç';
  end if;

  update recurring_items
     set name = trim(p_name), amount = p_amount, day_of_month = p_day_of_month,
         months_count = p_months_count, account_id = p_account
   where id = p_item;

  select greatest(coalesce(max(due_date), current_date), (current_date + interval '12 months')::date)
    into v_until from recurring_occurrences where item_id = p_item;

  if it.day_of_month is distinct from p_day_of_month or it.months_count is distinct from p_months_count
     or it.account_id is distinct from p_account then
    delete from recurring_occurrences
     where item_id = p_item and due_date >= current_date and status = 'planned' and actual_amount is null;
  end if;
  perform generate_occurrences(p_item, v_until, current_date);
  if p_months_count is not null then
    delete from recurring_occurrences
     where item_id = p_item and status = 'planned' and actual_amount is null
       and due_date >= (date_trunc('month', it.start_date) + make_interval(months => p_months_count))::date;
  end if;
end $$;

-- Günlük nakit akışı: nakit + vadesiz hesapların toplam bakiyesi, önümüzdeki günlerdeki
-- planlı giriş/çıkışlarla. Kart ödemeleri ekstrenin son ödeme gününde (kalan tutar) düşer.
-- Kategori bazlı tahmini harcamalar dahil değildir (günü belli değil); ekranda belirtilir.
create or replace function cash_flow(p_budget uuid, p_from date default current_date, p_days int default 45)
returns table (day date, kind text, title text, amount numeric, balance numeric)
language sql stable as $$
  with start as (
    select coalesce(sum(account_balance(a.id, p_from - 1)), 0) as bal
      from accounts a
     where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
  ),
  ev as (
    -- düzenli kalemler (kartta olmayanlar); erken "ödendi" işaretlenenler de vade gününde sayılır
    select o.due_date as day, i.kind::text as kind, i.name as title,
           case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount) as amount
      from recurring_occurrences o
      join recurring_items i on i.id = o.item_id and i.deleted_at is null
     where o.budget_id = p_budget and o.status in ('planned', 'paid') and o.statement_id is null
       and o.due_date between p_from and p_from + p_days
    union all
    -- kart ekstreleri: kalan tutar son ödeme gününde
    select s.due_date, 'card_due', a.name, -t.remaining
      from card_statements s
      join accounts a on a.id = s.card_account_id
      join v_statement_totals t on t.statement_id = s.id
     where s.budget_id = p_budget and s.status <> 'paid' and t.remaining > 0
       and s.due_date between p_from and p_from + p_days
    union all
    -- ileri tarihli işlemler (nakit / vadesiz hesaplarda)
    select t.occurred_on, t.kind::text, coalesce(t.description, 'İşlem'),
           case t.kind when 'income' then t.amount_base when 'refund' then t.amount_base
                       when 'expense' then -t.amount_base when 'card_payment' then -t.amount_base else 0 end
      from transactions t
      join accounts a on a.id = t.account_id and a.kind in ('bank', 'cash')
     where t.budget_id = p_budget and t.deleted_at is null and t.kind <> 'transfer'
       and t.occurred_on between p_from and p_from + p_days
  )
  select ev.day, ev.kind, ev.title, round(ev.amount, 2),
         round((select bal from start) + sum(ev.amount) over (order by ev.day, ev.amount desc, ev.title
                                                              rows between unbounded preceding and current row), 2)
    from ev
   where ev.amount <> 0
   order by ev.day, ev.amount desc, ev.title
$$;

-- Bütçenin toplam likit bakiyesi ve KMH limiti (Özet ve uyarılar için)
create or replace function liquidity(p_budget uuid, p_today date default current_date)
returns table (balance numeric, overdraft_limit numeric)
language sql stable as $$
  select coalesce(sum(account_balance(a.id, p_today)), 0), coalesce(sum(a.overdraft_limit), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
$$;
