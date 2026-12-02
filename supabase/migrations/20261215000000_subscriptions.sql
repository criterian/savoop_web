-- Abonelik ve fatura ayrımı, karttan çekim günü.
--
-- * Abonelik: tutarı sabit giderdir (Netflix, Spotify). Türü fixed_expense kalır, is_subscription işaretlenir;
--   böylece projeksiyon, nakit akışı ve hatırlatmalar değişmeden çalışır.
-- * Fatura: değişken gider (elektrik, su, doğalgaz), tür variable_expense.
-- * charge_day: kalem bir kredi kartına bağlıysa karttan çekildiği gün. Tekrar bu günde oluşur ve o günün
--   ekstresine girer; day_of_month faturanın son ödeme günü olarak kalır. Boşsa day_of_month kullanılır.

alter table recurring_items
  add column is_subscription boolean not null default false,
  add column charge_day smallint check (charge_day between 1 and 31),
  add constraint recurring_items_subscription_kind check (not is_subscription or kind = 'fixed_expense');

comment on column recurring_items.is_subscription is 'sabit tutarlı abonelik (Netflix, Spotify)';
comment on column recurring_items.charge_day is 'kredi kartından çekildiği gün (fatura kesimi); boşsa day_of_month';

-- Karta bağlı kalemde tekrar, çekim gününde oluşur
create or replace function generate_occurrences(p_item uuid, p_until date, p_from date default null) returns void
language plpgsql as $$
declare it recurring_items; cn char(2); m date; d date; last_month date; n int := 0; is_card boolean; v_day int;
begin
  select * into it from recurring_items where id = p_item;
  select country into cn from budgets where id = it.budget_id;
  is_card := exists (select 1 from credit_cards where account_id = it.account_id);
  v_day := case when is_card and it.charge_day is not null then it.charge_day else it.day_of_month end;

  last_month := coalesce(it.end_date,
                         (date_trunc('month', it.start_date)
                          + make_interval(months => (coalesce(it.months_count, 1200) - 1) * it.interval_months))::date);
  m := date_trunc('month', it.start_date)::date;

  while m <= least(p_until, last_month) loop
    d := clamp_day(extract(year from m)::int, extract(month from m)::int, v_day);
    if d >= it.start_date or n = 0 then
      if it.shift_to_business_day then d := next_business_day(d, cn); end if;
      if p_from is null or d >= p_from then
        insert into recurring_occurrences (budget_id, item_id, due_date, expected_amount, statement_id)
        values (it.budget_id, it.id, d, estimate_occurrence(it.id, d),
                case when is_card then ensure_statement(it.account_id, d) end)
        on conflict (item_id, due_date) do update
          set expected_amount = excluded.expected_amount,
              statement_id = excluded.statement_id, updated_at = now()
          where recurring_occurrences.actual_amount is null;
      end if;
      n := n + 1;
    end if;
    m := (m + make_interval(months => it.interval_months))::date;
  end loop;
end $$;

drop function add_recurring(uuid, recurring_kind, text, numeric, int, date, int, uuid, uuid, boolean, int);
create function add_recurring(
  p_budget uuid, p_kind recurring_kind, p_name text, p_amount numeric, p_day_of_month int,
  p_start_date date default current_date, p_months_count int default null,
  p_account uuid default null, p_category uuid default null,
  p_shift_to_business_day boolean default false, p_interval_months int default 1,
  p_is_subscription boolean default false, p_charge_day int default null
) returns uuid
language plpgsql as $$
declare v_id uuid; v_day int;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'ad gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  if coalesce(p_interval_months, 1) not in (1, 2, 3, 4, 6, 12) then raise exception 'sıklık 1, 2, 3, 4, 6 ya da 12 ay olmalı'; end if;
  if p_account is not null and not exists (select 1 from accounts where id = p_account and budget_id = p_budget) then
    raise exception 'hesap bu bütçeye ait değil';
  end if;
  if p_kind = 'income' and exists (select 1 from credit_cards where account_id = p_account) then
    raise exception 'gelir kredi kartına yatamaz; bir vadesiz ya da nakit hesap seç';
  end if;
  if coalesce(p_is_subscription, false) and p_kind <> 'fixed_expense' then raise exception 'abonelik sabit tutarlı bir gider olmalı'; end if;
  if p_charge_day is not null and (p_charge_day < 1 or p_charge_day > 31) then raise exception 'çekim günü 1 ile 31 arasında olmalı'; end if;

  -- ilk tekrar: karta bağlıysa çekim gününe göre
  v_day := case when p_charge_day is not null and exists (select 1 from credit_cards where account_id = p_account)
                then p_charge_day else p_day_of_month end;
  if clamp_day(extract(year from p_start_date)::int, extract(month from p_start_date)::int, v_day) < p_start_date then
    p_start_date := (date_trunc('month', p_start_date) + interval '1 month')::date;
  end if;

  insert into recurring_items (budget_id, kind, name, amount, estimate_method, day_of_month, start_date,
                               months_count, account_id, category_id, shift_to_business_day, interval_months,
                               is_subscription, charge_day)
  values (p_budget, p_kind, trim(p_name), p_amount,
          case when p_kind = 'variable_expense' then 'avg3'::estimate_method else 'fixed' end,
          p_day_of_month, p_start_date, p_months_count, p_account, p_category, p_shift_to_business_day,
          coalesce(p_interval_months, 1), coalesce(p_is_subscription, false), p_charge_day)
  returning id into v_id;

  perform generate_occurrences(v_id, (p_start_date + make_interval(months => greatest(12, 2 * coalesce(p_interval_months, 1))))::date);
  return v_id;
end $$;

drop function update_recurring(uuid, text, numeric, int, int, uuid, int, date);
create function update_recurring(
  p_item uuid, p_name text, p_amount numeric, p_day_of_month int,
  p_months_count int default null, p_account uuid default null,
  p_interval_months int default null, p_start_date date default null,
  p_is_subscription boolean default null, p_charge_day int default null
) returns void
language plpgsql as $$
declare it recurring_items; v_until date; v_interval int; v_start date;
begin
  select * into it from recurring_items where id = p_item;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(it.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'ad gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  v_interval := coalesce(p_interval_months, it.interval_months);
  if v_interval not in (1, 2, 3, 4, 6, 12) then raise exception 'sıklık 1, 2, 3, 4, 6 ya da 12 ay olmalı'; end if;
  if p_account is not null and not exists (select 1 from accounts where id = p_account and budget_id = it.budget_id) then
    raise exception 'hesap bu bütçeye ait değil';
  end if;
  if it.kind = 'income' and exists (select 1 from credit_cards where account_id = p_account) then
    raise exception 'gelir kredi kartına yatamaz; bir vadesiz ya da nakit hesap seç';
  end if;
  if coalesce(p_is_subscription, false) and it.kind <> 'fixed_expense' then raise exception 'abonelik sabit tutarlı bir gider olmalı'; end if;
  if p_charge_day is not null and (p_charge_day < 1 or p_charge_day > 31) then raise exception 'çekim günü 1 ile 31 arasında olmalı'; end if;

  v_start := coalesce(p_start_date, it.start_date);
  if p_start_date is not null and
     clamp_day(extract(year from v_start)::int, extract(month from v_start)::int, p_day_of_month) < v_start then
    v_start := (date_trunc('month', v_start) + interval '1 month')::date;
  end if;

  update recurring_items
     set name = trim(p_name), amount = p_amount, day_of_month = p_day_of_month,
         months_count = p_months_count, account_id = p_account,
         interval_months = v_interval, start_date = v_start,
         is_subscription = coalesce(p_is_subscription, is_subscription), charge_day = p_charge_day
   where id = p_item;

  select greatest(coalesce(max(due_date), current_date),
                  (current_date + make_interval(months => greatest(12, 2 * v_interval)))::date)
    into v_until from recurring_occurrences where item_id = p_item;

  if it.day_of_month is distinct from p_day_of_month or it.months_count is distinct from p_months_count
     or it.account_id is distinct from p_account or it.interval_months is distinct from v_interval
     or it.start_date is distinct from v_start or it.charge_day is distinct from p_charge_day then
    delete from recurring_occurrences
     where item_id = p_item and due_date >= current_date and status = 'planned' and actual_amount is null;
  end if;
  perform generate_occurrences(p_item, v_until, current_date);
  if p_months_count is not null then
    delete from recurring_occurrences
     where item_id = p_item and status = 'planned' and actual_amount is null
       and due_date >= (date_trunc('month', v_start) + make_interval(months => p_months_count * v_interval))::date;
  end if;
end $$;

drop function recurring_overview(uuid, date);
create function recurring_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, kind recurring_kind, name text, amount numeric, day_of_month smallint,
               account_id uuid, account_name text, months_count smallint, start_date date,
               next_due date, next_amount numeric, remaining int, interval_months smallint,
               is_subscription boolean, charge_day smallint, on_card boolean)
language sql stable as $$
  select ri.id, ri.kind, ri.name, ri.amount, ri.day_of_month, ri.account_id, a.name, ri.months_count, ri.start_date,
         n.due_date, coalesce(n.actual_amount, n.expected_amount),
         (select count(*)::int from recurring_occurrences o
           where o.item_id = ri.id and o.due_date >= p_today and o.status = 'planned'),
         ri.interval_months, ri.is_subscription, ri.charge_day, a.kind = 'credit_card'
    from recurring_items ri
    left join accounts a on a.id = ri.account_id
    left join lateral (
      select o.due_date, o.actual_amount, o.expected_amount from recurring_occurrences o
       where o.item_id = ri.id and o.due_date >= p_today and o.status = 'planned'
       order by o.due_date limit 1) n on true
   where ri.budget_id = p_budget and ri.deleted_at is null and ri.is_active
     and not exists (select 1 from loans l where l.recurring_item_id = ri.id)
   order by case when ri.kind = 'income' then 0 when ri.is_subscription then 2 when ri.kind = 'fixed_expense' then 1 else 3 end,
            ri.interval_months, ri.day_of_month, ri.name;
$$;

notify pgrst, 'reload schema';
