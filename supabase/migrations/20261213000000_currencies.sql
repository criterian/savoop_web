-- Para birimi: nakit, vadesiz ve vadeli hesaplar ile kişisel borç / alacaklar döviz olabilir.
--
-- * Hesabın bakiyesi kendi para biriminde tutulur (transactions.amount). amount_base her işlemde
--   bütçenin ana para birimine (TL) çevrilmiş tutardır; kategori harcamaları ve projeksiyon bununla çalışır.
-- * Toplamlar (likit bakiye, nakit akışı, net varlık, hedefler) döviz bakiyelerini TCMB'nin son kuruyla
--   (market_rates) TL'ye çevirir.
-- * Farklı para birimli iki hesap arasındaki transferde karşı hesaba geçen tutar ayrıca yazılır (counter_amount).
-- * Düzenli kalemler, krediler, kart ödemeleri ve planlı kalemler ana para birimindedir; döviz hesabına bağlanamaz.
-- * Kredi kartları ve krediler TL kalır.

alter table transactions add column counter_amount numeric(14, 2) check (counter_amount > 0); -- transferde karşı hesaba geçen
alter table personal_debts add column currency char(3) not null default 'TRY';

-- ---------------------------------------------------------------------------
-- Kur yardımcıları
-- ---------------------------------------------------------------------------

-- 1 birim p_currency kaç p_base eder (kurlar TL karşılığıdır). Kur yoksa null.
create function fx_rate(p_currency text, p_base text default 'TRY') returns numeric
language sql stable as $$
  select case when p_currency = p_base then 1::numeric
              else (case when p_currency = 'TRY' then 1::numeric
                         else (select price from market_rates where code = p_currency and kind = 'fx') end)
                 / nullif(case when p_base = 'TRY' then 1::numeric
                               else (select price from market_rates where code = p_base and kind = 'fx') end, 0) end
$$;

create function budget_base(p_budget uuid) returns char(3)
language sql stable as $$ select base_currency from budgets where id = p_budget $$;

-- Tutarı bütçenin ana para birimine çevirir (kur yoksa null)
create function to_base(p_amount numeric, p_currency text, p_budget uuid) returns numeric
language sql stable as $$ select round(p_amount * fx_rate(p_currency, budget_base(p_budget)), 2) $$;

create function check_currency(p_currency text) returns void
language plpgsql stable as $$
begin
  if p_currency is null or (p_currency <> 'TRY' and not exists (select 1 from market_rates where code = p_currency and kind = 'fx')) then
    raise exception 'para birimi desteklenmiyor: %', coalesce(p_currency, '-');
  end if;
end $$;

create function account_currency(p_account uuid) returns char(3)
language sql stable as $$ select currency from accounts where id = p_account $$;

-- ---------------------------------------------------------------------------
-- Kurallar (tetikleyiciler): her yoldan gelen kayıt için aynı denetim
-- ---------------------------------------------------------------------------

-- Düzenli kalem, kredi, planlı kalem ve tekrar ödemesi yalnızca ana para birimli hesapla
create function check_base_account_ref() returns trigger language plpgsql as $$
declare v_account uuid;
begin
  if tg_table_name = 'recurring_occurrences' then v_account := new.paid_from_account;
  else v_account := new.account_id; end if;
  if v_account is not null and account_currency(v_account) <> budget_base(new.budget_id) then
    raise exception 'döviz hesabı burada kullanılamaz; % hesabı seç', budget_base(new.budget_id);
  end if;
  return new;
end $$;
create trigger recurring_items_base_account before insert or update of account_id on recurring_items
  for each row execute function check_base_account_ref();
create trigger planned_items_base_account before insert or update of account_id on planned_items
  for each row execute function check_base_account_ref();
create trigger recurring_occurrences_base_account before insert or update of paid_from_account on recurring_occurrences
  for each row execute function check_base_account_ref();

-- İşlem hesabın para biriminde tutulur; ana para birimindeki karşılığı kurla hesaplanır
create function set_transaction_base() returns trigger language plpgsql as $$
declare v_cur char(3); v_base char(3); v_rate numeric;
begin
  v_cur := account_currency(new.account_id);
  v_base := budget_base(new.budget_id);
  if new.kind = 'card_payment' and v_cur <> v_base then
    raise exception 'kart borcu döviz hesabından ödenemez; % hesabı seç', v_base;
  end if;
  if new.currency is distinct from v_cur then
    raise exception 'bu ödeme % hesabından yapılmalı', new.currency;
  end if;
  if new.kind <> 'transfer'
     and (tg_op = 'INSERT' or new.amount is distinct from old.amount or new.currency is distinct from old.currency) then
    if new.currency = v_base then
      new.fx_rate := 1;
      new.amount_base := new.amount;
    else
      v_rate := fx_rate(new.currency, v_base);
      if v_rate is null then raise exception '% için kur bulunamadı', new.currency; end if;
      new.fx_rate := v_rate;
      new.amount_base := round(new.amount * v_rate, 2);
    end if;
  end if;
  return new;
end $$;
create trigger transactions_base before insert or update of amount, currency, account_id, kind on transactions
  for each row execute function set_transaction_base();

-- Kişisel borçta hesap, borcun para biriminde olmalı
create function check_debt_account() returns trigger language plpgsql as $$
declare v_cur char(3);
begin
  if tg_table_name = 'personal_debts' then
    perform check_currency(new.currency);
    v_cur := new.currency;
  else
    select currency into v_cur from personal_debts where id = new.debt_id;
  end if;
  if new.account_id is not null and account_currency(new.account_id) <> v_cur then
    raise exception 'hesabın para birimi borcunkiyle aynı olmalı (%)', v_cur;
  end if;
  return new;
end $$;
create trigger personal_debts_account before insert or update of account_id, currency on personal_debts
  for each row execute function check_debt_account();
create trigger debt_payments_account before insert or update of account_id on debt_payments
  for each row execute function check_debt_account();

-- Hareketi olan hesabın ya da ödemesi olan borcun para birimi değişmez
create function guard_currency_change() returns trigger language plpgsql as $$
begin
  if new.currency is distinct from old.currency then
    perform check_currency(new.currency);
    if tg_table_name = 'accounts' then
      if old.kind = 'credit_card' then raise exception 'kredi kartının para birimi değişmez'; end if;
      if exists (select 1 from transactions where (account_id = old.id or counter_account_id = old.id) and deleted_at is null)
         or exists (select 1 from recurring_items where account_id = old.id and deleted_at is null)
         or exists (select 1 from planned_items where account_id = old.id)
         or exists (select 1 from personal_debts where account_id = old.id)
         or exists (select 1 from debt_payments where account_id = old.id)
         or exists (select 1 from recurring_occurrences where paid_from_account = old.id) then
        raise exception 'hareketi olan hesabın para birimi değiştirilemez';
      end if;
    elsif exists (select 1 from debt_payments where debt_id = old.id) then
      raise exception 'ödemesi olan borcun para birimi değiştirilemez';
    end if;
  end if;
  return new;
end $$;
create trigger accounts_currency_guard before update of currency on accounts
  for each row execute function guard_currency_change();
create trigger personal_debts_currency_guard before update of currency on personal_debts
  for each row execute function guard_currency_change();

-- ---------------------------------------------------------------------------
-- Varsayılan hesap: ana para birimindeki ilk nakit / vadesiz hesap
-- ---------------------------------------------------------------------------
create or replace function find_default_cash_account(p_budget uuid) returns uuid
language sql stable as $$
  select a.id from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
     and a.currency = budget_base(p_budget)
   order by a.sort_order, a.created_at limit 1
$$;

create or replace function default_cash_account(p_budget uuid) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  v_id := find_default_cash_account(p_budget);
  if v_id is null then
    insert into accounts (budget_id, kind, name, currency, sort_order)
    values (p_budget, 'bank', 'Banka / nakit', budget_base(p_budget), 0)
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Bakiye: hesabın kendi para biriminde
-- ---------------------------------------------------------------------------
create or replace function account_balance(p_account uuid, p_as_of date default current_date) returns numeric
language sql stable as $$
  with a as (select * from accounts where id = p_account),
       d as (select find_default_cash_account(a.budget_id) as id from a)
  select a.opening_balance
       + coalesce((select sum(case t.kind when 'income' then t.amount when 'refund' then t.amount
                                          when 'expense' then -t.amount when 'card_payment' then -t.amount
                                          when 'transfer' then -t.amount else 0 end)
                     from transactions t
                    where t.account_id = a.id and t.deleted_at is null and t.occurred_on <= p_as_of), 0)
       + coalesce((select sum(coalesce(t.counter_amount, t.amount)) from transactions t
                    where t.counter_account_id = a.id and t.kind = 'transfer' and t.deleted_at is null
                      and t.occurred_on <= p_as_of), 0)
       + coalesce((select sum(case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount))
                     from recurring_occurrences o
                     join recurring_items i on i.id = o.item_id and i.deleted_at is null
                    where o.status = 'paid' and o.statement_id is null and coalesce(o.paid_on, o.due_date) <= p_as_of
                      and coalesce(o.paid_from_account, i.account_id, (select id from d)) = a.id), 0)
       + coalesce((select sum(case pd.direction when 'borrowed' then pd.amount else -pd.amount end)
                     from personal_debts pd where pd.account_id = a.id and pd.issued_on <= p_as_of), 0)
       + coalesce((select sum(case pd.direction when 'lent' then dp.amount else -dp.amount end)
                     from debt_payments dp join personal_debts pd on pd.id = dp.debt_id
                    where dp.account_id = a.id and dp.paid_on <= p_as_of), 0)
    from a
$$;

-- ---------------------------------------------------------------------------
-- Hesap ekleme / düzenleme
-- ---------------------------------------------------------------------------
drop function add_account(uuid, account_kind, text, numeric, numeric, numeric);
create function add_account(
  p_budget uuid, p_kind account_kind, p_name text, p_balance numeric default 0,
  p_overdraft_limit numeric default 0, p_overdraft_rate numeric default null, p_currency char(3) default null
) returns uuid
language plpgsql as $$
declare v_id uuid; v_cur char(3) := coalesce(upper(p_currency), budget_base(p_budget));
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_kind not in ('bank', 'cash') then raise exception 'hesap türü nakit ya da vadesiz olmalı'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hesap adı gerekli'; end if;
  perform check_currency(v_cur);
  insert into accounts (budget_id, kind, name, currency, opening_balance, overdraft_limit, overdraft_rate, balance_checked_on, sort_order)
  values (p_budget, p_kind, trim(p_name), v_cur, coalesce(p_balance, 0),
          case when p_kind = 'bank' then coalesce(p_overdraft_limit, 0) else 0 end,
          case when p_kind = 'bank' then p_overdraft_rate end, current_date,
          (select coalesce(max(sort_order), 0) + 1 from accounts where budget_id = p_budget))
  returning id into v_id;
  return v_id;
end $$;

drop function update_account(uuid, text, numeric, numeric);
create function update_account(
  p_account uuid, p_name text, p_overdraft_limit numeric default 0, p_overdraft_rate numeric default null,
  p_currency char(3) default null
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
         currency = coalesce(upper(p_currency), currency),
         overdraft_limit = case when kind = 'bank' then coalesce(p_overdraft_limit, 0) else 0 end,
         overdraft_rate = case when kind = 'bank' then p_overdraft_rate end
   where id = p_account;
end $$;

-- Vadeli hesap: para birimi seçilebilir; kaynak hesap aynı para biriminde olmalı
drop function add_deposit(uuid, text, numeric, numeric, date, date, numeric, uuid);
create function add_deposit(
  p_budget uuid, p_name text, p_amount numeric, p_rate numeric, p_start date, p_end date,
  p_withholding numeric default 0, p_from_account uuid default null, p_currency char(3) default null
) returns uuid
language plpgsql as $$
declare v_id uuid; v_cur char(3) := coalesce(upper(p_currency), budget_base(p_budget));
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'hesap adı gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  perform check_currency(v_cur);
  perform check_deposit_terms(p_rate, p_start, p_end, p_withholding);
  if p_from_account is not null and not exists (
       select 1 from accounts where id = p_from_account and budget_id = p_budget and kind in ('bank', 'cash')) then
    raise exception 'kaynak hesap bu bütçenin nakit ya da vadesiz hesabı olmalı';
  end if;
  if p_from_account is not null and account_currency(p_from_account) <> v_cur then
    raise exception 'kaynak hesap da % olmalı', v_cur;
  end if;

  insert into accounts (budget_id, kind, name, currency, opening_balance, deposit_rate, deposit_start, deposit_end,
                        withholding_rate, balance_checked_on, sort_order)
  values (p_budget, 'savings', trim(p_name), v_cur, case when p_from_account is null then p_amount else 0 end,
          p_rate, p_start, p_end, coalesce(p_withholding, 0), current_date,
          (select coalesce(max(sort_order), 0) + 1 from accounts where budget_id = p_budget))
  returning id into v_id;

  if p_from_account is not null then
    perform add_transfer(p_from_account, v_id, p_amount, p_start, 'Vadeliye aktarım: ' || trim(p_name));
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Transfer: para birimleri farklıysa karşı hesaba geçen tutar gerekir
-- ---------------------------------------------------------------------------
drop function add_transfer(uuid, uuid, numeric, date, text);
create function add_transfer(
  p_from uuid, p_to uuid, p_amount numeric, p_occurred_on date default current_date, p_description text default null,
  p_counter_amount numeric default null
) returns uuid
language plpgsql as $$
declare f accounts; t accounts; v_id uuid; v_base char(3); v_amount_base numeric;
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
  v_base := budget_base(f.budget_id);

  if f.currency = t.currency then
    p_counter_amount := null;
    v_amount_base := to_base(p_amount, f.currency, f.budget_id);
  else
    if p_counter_amount is null or p_counter_amount <= 0 then
      raise exception 'para birimleri farklı: % hesabına geçen % tutarını yaz', t.name, t.currency;
    end if;
    v_amount_base := case when f.currency = v_base then p_amount
                          when t.currency = v_base then p_counter_amount
                          else to_base(p_amount, f.currency, f.budget_id) end;
  end if;
  if v_amount_base is null then raise exception '% için kur bulunamadı', f.currency; end if;

  insert into transactions (budget_id, account_id, counter_account_id, kind, occurred_on, amount, counter_amount, currency,
                            fx_rate, amount_base, description, created_by)
  values (f.budget_id, f.id, t.id, 'transfer', p_occurred_on, p_amount, round(p_counter_amount, 2), f.currency,
          round(v_amount_base / p_amount, 8), v_amount_base,
          coalesce(nullif(trim(p_description), ''), 'Transfer'), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Harcama / iade: döviz hesabından da girilebilir (TL karşılığı tetikleyicide)
-- ---------------------------------------------------------------------------
create or replace function add_transaction(
  p_budget uuid, p_kind txn_kind, p_amount numeric, p_occurred_on date default current_date,
  p_account uuid default null, p_category uuid default null, p_description text default null,
  p_occurred_time time default null
) returns uuid
language plpgsql as $$
declare v_id uuid; v_account uuid; v_cur char(3);
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_kind not in ('expense', 'refund', 'income') then raise exception 'bu işlem türü buradan eklenemez'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;

  v_account := coalesce(p_account, default_cash_account(p_budget));
  select a.currency into v_cur from accounts a where a.id = v_account and a.budget_id = p_budget;
  if v_cur is null then raise exception 'hesap bu bütçeye ait değil'; end if;
  if p_category is not null and not exists (select 1 from categories where id = p_category and budget_id = p_budget) then
    raise exception 'kategori bu bütçeye ait değil';
  end if;

  insert into transactions (budget_id, account_id, category_id, kind, occurred_on, occurred_time, amount, currency, amount_base,
                            description, created_by)
  values (p_budget, v_account, p_category, p_kind, p_occurred_on, date_trunc('minute', p_occurred_time)::time, p_amount, v_cur, p_amount,
          nullif(trim(p_description), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function update_transaction(
  p_id uuid, p_kind txn_kind, p_amount numeric, p_occurred_on date,
  p_account uuid default null, p_category uuid default null, p_description text default null,
  p_occurred_time time default null
) returns void
language plpgsql as $$
declare t transactions; v_account uuid; v_cur char(3);
begin
  select * into t from transactions where id = p_id;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(t.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if t.kind not in ('expense', 'refund', 'income') or p_kind not in ('expense', 'refund', 'income') then
    raise exception 'bu işlem türü buradan düzenlenemez';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;

  v_account := coalesce(p_account, default_cash_account(t.budget_id));
  select a.currency into v_cur from accounts a where a.id = v_account and a.budget_id = t.budget_id;
  if v_cur is null then raise exception 'hesap bu bütçeye ait değil'; end if;

  update transactions
     set kind = p_kind, amount = p_amount, currency = v_cur,
         occurred_on = p_occurred_on, occurred_time = date_trunc('minute', p_occurred_time)::time, account_id = v_account, category_id = p_category,
         description = nullif(trim(p_description), ''),
         statement_id = case when v_account = t.account_id then statement_id end
   where id = p_id;
end $$;

-- ---------------------------------------------------------------------------
-- Kişisel borç / alacak
-- ---------------------------------------------------------------------------
drop function add_debt(uuid, text, debt_direction, numeric, date, date, uuid, text);
create function add_debt(
  p_budget uuid, p_person text, p_direction debt_direction, p_amount numeric,
  p_issued_on date default current_date, p_due_date date default null, p_account uuid default null, p_note text default null,
  p_currency char(3) default null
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
  insert into personal_debts (budget_id, person, direction, amount, currency, issued_on, due_date, account_id, note)
  values (p_budget, trim(p_person), p_direction, p_amount, coalesce(upper(p_currency), budget_base(p_budget)),
          p_issued_on, p_due_date, p_account, nullif(trim(p_note), ''))
  returning id into v_id;
  return v_id;
end $$;

drop function update_debt(uuid, text, numeric, date, date, uuid, text);
create function update_debt(
  p_debt uuid, p_person text, p_amount numeric, p_issued_on date, p_due_date date default null,
  p_account uuid default null, p_note text default null, p_currency char(3) default null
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
     set person = trim(p_person), amount = p_amount, currency = coalesce(upper(p_currency), currency),
         issued_on = p_issued_on, due_date = p_due_date, account_id = p_account, note = nullif(trim(p_note), '')
   where id = p_debt;
end $$;

drop function debt_overview(uuid);
create function debt_overview(p_budget uuid)
returns table (id uuid, person text, direction debt_direction, amount numeric, paid numeric, remaining numeric,
               issued_on date, due_date date, account_id uuid, account_name text, note text, last_paid_on date,
               currency char(3), remaining_base numeric)
language sql stable as $$
  select d.id, d.person, d.direction, d.amount, v.paid, v.remaining, d.issued_on, d.due_date, d.account_id, a.name, d.note,
         (select max(p.paid_on) from debt_payments p where p.debt_id = d.id),
         d.currency, to_base(v.remaining, d.currency, d.budget_id)
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
    left join accounts a on a.id = d.account_id
   where d.budget_id = p_budget
   order by v.remaining = 0, d.due_date nulls last, d.issued_on desc
$$;

-- ---------------------------------------------------------------------------
-- Listeler ve toplamlar
-- ---------------------------------------------------------------------------
drop function account_overview(uuid, date);
create function account_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, kind account_kind, name text, currency char(3), balance numeric,
               overdraft_limit numeric, overdraft_rate numeric, balance_checked_on date, is_default boolean,
               balance_base numeric)
language sql stable as $$
  select a.id, a.kind, a.name, a.currency, b.bal, a.overdraft_limit, a.overdraft_rate,
         a.balance_checked_on, a.id = find_default_cash_account(p_budget), to_base(b.bal, a.currency, p_budget)
    from accounts a
    cross join lateral (select account_balance(a.id, p_today) as bal) b
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
   order by a.sort_order, a.created_at
$$;

drop function deposit_overview(uuid, date);
create function deposit_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, name text, balance numeric, deposit_rate numeric, deposit_start date, deposit_end date,
               withholding_rate numeric, expected_interest numeric, accrued_interest numeric, days_left int,
               currency char(3), balance_base numeric)
language sql stable as $$
  select a.id, a.name, b.bal, a.deposit_rate, a.deposit_start, a.deposit_end, a.withholding_rate,
         deposit_interest(b.bal, a.deposit_rate, a.deposit_start, a.deposit_end, a.withholding_rate),
         deposit_interest(b.bal, a.deposit_rate, a.deposit_start, least(p_today, a.deposit_end), a.withholding_rate),
         greatest(a.deposit_end - p_today, 0), a.currency, to_base(b.bal, a.currency, p_budget)
    from accounts a
    cross join lateral (select account_balance(a.id, p_today) as bal) b
   where a.budget_id = p_budget and a.kind = 'savings' and a.deleted_at is null and not a.is_archived
   order by a.deposit_end nulls last, a.sort_order
$$;

create or replace function liquidity(p_budget uuid, p_today date default current_date)
returns table (balance numeric, overdraft_limit numeric)
language sql stable as $$
  select coalesce(sum(to_base(account_balance(a.id, p_today), a.currency, p_budget)), 0),
         coalesce(sum(to_base(a.overdraft_limit, a.currency, p_budget)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
$$;

create or replace function net_worth_parts(p_budget uuid, p_today date default current_date)
returns table (part text, amount numeric)
language sql stable as $$
  select 'liquid', coalesce(sum(to_base(account_balance(a.id, p_today), a.currency, p_budget)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
  union all
  select 'deposits', coalesce(sum(to_base(account_balance(a.id, p_today), a.currency, p_budget)), 0)
    from accounts a
   where a.budget_id = p_budget and a.kind = 'savings' and a.deleted_at is null and not a.is_archived
  union all
  select 'holdings', coalesce(sum(round(h.quantity * h.unit_price, 2)), 0) from holdings h where h.budget_id = p_budget
  union all
  select 'receivables', coalesce(sum(to_base(v.remaining, d.currency, p_budget)), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'lent'
  union all
  select 'cards', -coalesce(sum(case when t.statement_date <= p_today then t.remaining
                                     else greatest(t.purchases + t.installments - t.paid, 0) end), 0)
    from v_statement_totals t join card_statements s on s.id = t.statement_id
   where t.budget_id = p_budget and s.status <> 'paid'
  union all
  select 'payables', -coalesce(sum(to_base(v.remaining, d.currency, p_budget)), 0)
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed'
$$;

create or replace function goal_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, name text, target_amount numeric, target_date date, account_id uuid, account_name text,
               saved_amount numeric, current_amount numeric, months_left int, monthly_needed numeric, note text)
language sql stable as $$
  select g.id, g.name, g.target_amount, g.target_date, g.account_id, a.name, g.saved_amount, c.cur, m.months,
         case when g.target_date is null or c.cur >= g.target_amount then null
              else round((g.target_amount - c.cur) / greatest(m.months, 1), 2) end,
         g.note
    from savings_goals g
    left join accounts a on a.id = g.account_id
    cross join lateral (select case when g.account_id is not null
                                    then greatest(coalesce(to_base(account_balance(g.account_id, p_today), a.currency, p_budget), 0), 0)
                                    else g.saved_amount end as cur) c
    cross join lateral (select case when g.target_date is null then null
                                    else greatest(((extract(year from age(g.target_date, p_today)) * 12
                                                   + extract(month from age(g.target_date, p_today))))::int, 0) end as months) m
   where g.budget_id = p_budget
   order by g.target_date nulls last, g.created_at
$$;

-- Transfer ekranı: hedeflerin para birimi de döner (hesap ve borçta farklı olabilir)
drop function transfer_targets(uuid, date);
create function transfer_targets(p_budget uuid, p_today date default current_date)
returns table (kind text, id uuid, name text, detail text, amount numeric, due_date date, currency char(3))
language sql stable as $$
  select 'account', a.id, a.name,
         case a.kind when 'cash' then 'Nakit' when 'bank' then 'Vadesiz' else 'Vadeli' end, account_balance(a.id, p_today), null::date,
         a.currency
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash', 'savings') and a.deleted_at is null and not a.is_archived
  union all
  select 'card', a.id, a.name,
         'Toplam borç ' || tr_money(coalesce(sum(t.remaining), 0)),
         (select t2.remaining from card_statements s2 join v_statement_totals t2 on t2.statement_id = s2.id
           where s2.card_account_id = a.id and s2.status <> 'paid' and t2.remaining > 0 and s2.statement_date <= p_today
           order by s2.due_date limit 1),
         (select s2.due_date from card_statements s2 join v_statement_totals t2 on t2.statement_id = s2.id
           where s2.card_account_id = a.id and s2.status <> 'paid' and t2.remaining > 0
           order by s2.due_date limit 1),
         a.currency
    from accounts a
    left join card_statements s on s.card_account_id = a.id and s.status <> 'paid'
    left join v_statement_totals t on t.statement_id = s.id and t.remaining > 0
   where a.budget_id = p_budget and a.kind = 'credit_card' and a.deleted_at is null and not a.is_archived
   group by a.id, a.name, a.sort_order, a.currency
  union all
  select 'loan', l.id, l.name, 'Sıradaki taksit', coalesce(o.actual_amount, o.expected_amount), o.due_date, budget_base(p_budget)
    from loans l
    cross join lateral (select * from recurring_occurrences x
                         where x.item_id = l.recurring_item_id and x.status = 'planned'
                         order by x.due_date limit 1) o
   where l.budget_id = p_budget and l.closed_on is null
  union all
  select 'debt', d.id, d.person, 'Kalan borç', v.remaining, d.due_date, d.currency
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed' and v.remaining > 0
  order by 1, 6 nulls last, 3
$$;

-- Nakit akışı: döviz bakiyeleri ve borçlar TL karşılığıyla
create or replace function cash_flow(p_budget uuid, p_from date default current_date, p_days int default 45)
returns table (day date, kind text, title text, amount numeric, balance numeric)
language sql stable as $$
  with start as (
    select coalesce(sum(to_base(account_balance(a.id, p_from - 1), a.currency, p_budget)), 0) as bal
      from accounts a
     where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
  ),
  ev as (
    select coalesce(o.paid_on, o.due_date) as day, i.kind::text as kind, i.name as title,
           case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount) as amount
      from recurring_occurrences o
      join recurring_items i on i.id = o.item_id and i.deleted_at is null
     where o.budget_id = p_budget and o.status in ('planned', 'paid') and o.statement_id is null
       and coalesce(o.paid_on, o.due_date) between p_from and p_from + p_days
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
    select d.due_date, case d.direction when 'borrowed' then 'debt_out' else 'debt_in' end,
           case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end,
           to_base(case d.direction when 'borrowed' then -v.remaining else v.remaining end, d.currency, p_budget)
      from personal_debts d join v_debt_balances v on v.debt_id = d.id
     where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days
    union all
    select d.issued_on, 'debt_issue',
           case d.direction when 'borrowed' then d.person || ' · alınan borç' else d.person || ' · verilen borç' end,
           to_base(case d.direction when 'borrowed' then d.amount else -d.amount end, d.currency, p_budget)
      from personal_debts d
     where d.budget_id = p_budget and d.account_id is not null and d.issued_on between p_from and p_from + p_days
    union all
    select p.paid_on, 'debt_payment',
           case d.direction when 'lent' then d.person || ' · tahsilat' else d.person || ' · geri ödeme' end,
           to_base(case d.direction when 'lent' then p.amount else -p.amount end, d.currency, p_budget)
      from debt_payments p join personal_debts d on d.id = p.debt_id
     where p.budget_id = p_budget and p.account_id is not null and p.paid_on between p_from and p_from + p_days
    union all
    select p.due_date, case p.kind when 'income' then 'planned_in' else 'planned_out' end, p.name,
           case p.kind when 'income' then p.amount else -p.amount end
      from planned_items p
     where p.budget_id = p_budget and p.transaction_id is null and p.certainty = 'expected'
       and not exists (select 1 from credit_cards cc where cc.account_id = p.account_id)
       and p.due_date between p_from and p_from + p_days
  )
  select ev.day, ev.kind, ev.title, round(ev.amount, 2),
         round((select bal from start) + sum(ev.amount) over (order by ev.day, ev.amount desc, ev.title
                                                              rows between unbounded preceding and current row), 2)
    from ev
   where ev.amount <> 0
   order by ev.day, ev.amount desc, ev.title
$$;

-- Yaklaşanlar: döviz borçları TL karşılığıyla, başlıkta para birimi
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
         case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end
           || case when d.currency <> budget_base(p_budget) then ' (' || d.currency || ')' else '' end,
         null, to_base(v.remaining, d.currency, p_budget), null, d.currency <> budget_base(p_budget)
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days
  union all
  select p.due_date, 'planned', p.name, acc.name, p.amount, null, false
    from planned_items p
    left join accounts acc on acc.id = p.account_id
   where p.budget_id = p_budget and p.kind = 'expense' and p.transaction_id is null and p.certainty = 'expected'
     and p.due_date between p_from and p_from + p_days
  union all
  -- vadeli hesap vade sonu (bakiye + beklenen net faiz), TL karşılığı
  select o.deposit_end, 'deposit_due', o.name, o.name, to_base(o.balance + o.expected_interest, o.currency, p_budget), null, true
    from deposit_overview(p_budget, p_from) o
   where o.deposit_end between p_from and p_from + p_days
   order by 1, 2
$$;

notify pgrst, 'reload schema';
