-- Dövizli abonelik ve sabit giderler: tutar kendi para biriminde saklanır, TL karşılığı güncel TCMB kuruyla hesaplanır
-- (gelecek tekrarları refresh_fx_occurrences her saat günceller).

drop function add_recurring(uuid, recurring_kind, text, numeric, int, date, int, uuid, uuid, boolean, int, boolean, int);
drop function update_recurring(uuid, text, numeric, int, int, uuid, int, date, boolean, int);
drop function recurring_overview(uuid, date);
drop function occurrence_overview(uuid, date);

CREATE OR REPLACE FUNCTION public.add_recurring(p_budget uuid, p_kind recurring_kind, p_name text, p_amount numeric, p_day_of_month integer, p_start_date date DEFAULT CURRENT_DATE, p_months_count integer DEFAULT NULL::integer, p_account uuid DEFAULT NULL::uuid, p_category uuid DEFAULT NULL::uuid, p_shift_to_business_day boolean DEFAULT false, p_interval_months integer DEFAULT 1, p_is_subscription boolean DEFAULT false, p_charge_day integer DEFAULT NULL::integer, p_currency text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
declare v_id uuid; v_day int; v_cur char(3) := coalesce(upper(p_currency), budget_base(p_budget));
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

  if v_cur <> budget_base(p_budget) then
    if p_kind <> 'fixed_expense' then raise exception 'döviz yalnızca sabit gider ve abonelikte kullanılabilir'; end if;
    perform check_currency(v_cur);
    if fx_rate(v_cur, budget_base(p_budget)) is null then raise exception '% için kur bulunamadı', v_cur; end if;
  end if;

  -- ilk tekrar: karta bağlıysa çekim gününe göre
  v_day := case when p_charge_day is not null and exists (select 1 from credit_cards where account_id = p_account)
                then p_charge_day else p_day_of_month end;
  if clamp_day(extract(year from p_start_date)::int, extract(month from p_start_date)::int, v_day) < p_start_date then
    p_start_date := (date_trunc('month', p_start_date) + interval '1 month')::date;
  end if;

  insert into recurring_items (budget_id, kind, name, amount, estimate_method, day_of_month, start_date,
                               months_count, account_id, category_id, shift_to_business_day, interval_months,
                               is_subscription, charge_day, currency)
  values (p_budget, p_kind, trim(p_name), p_amount,
          case when p_kind = 'variable_expense' then 'avg3'::estimate_method else 'fixed' end,
          p_day_of_month, p_start_date, p_months_count, p_account, p_category, p_shift_to_business_day,
          coalesce(p_interval_months, 1), coalesce(p_is_subscription, false), p_charge_day, v_cur)
  returning id into v_id;

  perform generate_occurrences(v_id, (p_start_date + make_interval(months => greatest(12, 2 * coalesce(p_interval_months, 1))))::date);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.update_recurring(p_item uuid, p_name text, p_amount numeric, p_day_of_month integer, p_months_count integer DEFAULT NULL::integer, p_account uuid DEFAULT NULL::uuid, p_interval_months integer DEFAULT NULL::integer, p_start_date date DEFAULT NULL::date, p_is_subscription boolean DEFAULT NULL::boolean, p_charge_day integer DEFAULT NULL::integer, p_currency text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare it recurring_items; v_until date; v_interval int; v_start date; v_cur char(3);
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

  v_cur := coalesce(upper(p_currency), it.currency);
  if v_cur <> budget_base(it.budget_id) then
    if it.kind <> 'fixed_expense' then raise exception 'döviz yalnızca sabit gider ve abonelikte kullanılabilir'; end if;
    perform check_currency(v_cur);
    if fx_rate(v_cur, budget_base(it.budget_id)) is null then raise exception '% için kur bulunamadı', v_cur; end if;
  end if;

  v_start := coalesce(p_start_date, it.start_date);
  if p_start_date is not null and
     clamp_day(extract(year from v_start)::int, extract(month from v_start)::int, p_day_of_month) < v_start then
    v_start := (date_trunc('month', v_start) + interval '1 month')::date;
  end if;

  update recurring_items
     set name = trim(p_name), amount = p_amount, day_of_month = p_day_of_month,
         months_count = p_months_count, account_id = p_account,
         interval_months = v_interval, start_date = v_start,
         is_subscription = coalesce(p_is_subscription, is_subscription), charge_day = p_charge_day, currency = v_cur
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
end $function$;

CREATE OR REPLACE FUNCTION public.recurring_overview(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(id uuid, kind recurring_kind, name text, amount numeric, day_of_month smallint, account_id uuid, account_name text, months_count smallint, start_date date, next_due date, next_amount numeric, remaining integer, interval_months smallint, is_subscription boolean, charge_day smallint, on_card boolean, currency character)
 LANGUAGE sql
 STABLE
AS $function$
  select ri.id, ri.kind, ri.name, ri.amount, ri.day_of_month, ri.account_id, a.name, ri.months_count, ri.start_date,
         n.due_date, coalesce(n.actual_amount, n.expected_amount),
         (select count(*)::int from recurring_occurrences o
           where o.item_id = ri.id and o.due_date >= p_today and o.status = 'planned'),
         ri.interval_months, ri.is_subscription, ri.charge_day, a.kind = 'credit_card', ri.currency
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
$function$;

CREATE OR REPLACE FUNCTION public.occurrence_overview(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(id uuid, item_id uuid, kind recurring_kind, name text, account_name text, on_card boolean, due_date date, expected_amount numeric, actual_amount numeric, estimate_method estimate_method, phase text, currency character, original_amount numeric)
 LANGUAGE sql
 STABLE
AS $function$
  select o.id, i.id, i.kind, i.name, a.name, o.statement_id is not null, o.due_date,
         o.expected_amount, o.actual_amount, i.estimate_method,
         case when o.status = 'skipped' then 'skipped'
              when o.status = 'paid' or (o.statement_id is not null and o.actual_amount is not null) then 'done'
              when o.due_date < p_today then 'overdue'
              when o.due_date <= p_today + 7 then 'due'
              else 'upcoming' end,
         i.currency, case when i.currency <> budget_base(p_budget) then coalesce(o.actual_fx, i.amount) end
    from recurring_occurrences o
    join recurring_items i on i.id = o.item_id and i.deleted_at is null
    left join accounts a on a.id = i.account_id
   where o.budget_id = p_budget
     and o.due_date <= p_today + 35
     and o.due_date >= p_today - 45
   order by o.due_date, i.name;
$function$;

CREATE OR REPLACE FUNCTION public.set_occurrence_amount(p_occurrence uuid, p_amount numeric, p_paid boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare o recurring_occurrences; v_fx numeric;
begin
  select * into o from recurring_occurrences where id = p_occurrence;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(o.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'tutar sıfır ya da daha büyük olmalı'; end if;

  -- dövizli kalem: ödendiği andaki döviz tutarı saklanır; ücret sonradan değişse de geçmiş ödeme değişmez
  select coalesce((select loan_installment_fx(l.id, o.due_date) from loans l where l.recurring_item_id = i.id), i.amount) into v_fx
    from recurring_items i where i.id = o.item_id and i.currency <> budget_base(i.budget_id);

  update recurring_occurrences
     set actual_amount = round(p_amount, 2), actual_fx = coalesce(actual_fx, v_fx),
         status = case when p_paid and statement_id is null then 'paid'::occurrence_status else status end
   where id = p_occurrence;
  perform refresh_item_estimates(o.item_id);
end $function$;

CREATE OR REPLACE FUNCTION public.reset_occurrence(p_occurrence uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare o recurring_occurrences;
begin
  select * into o from recurring_occurrences where id = p_occurrence;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(o.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  update recurring_occurrences set status = 'planned', actual_amount = null, actual_fx = null where id = p_occurrence;
  perform refresh_item_estimates(o.item_id);
end $function$;

CREATE OR REPLACE FUNCTION public.set_occurrence_base()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
declare it recurring_items;
begin
  -- karttan çekilmiş (günü geçmiş) kaydın TL karşılığı çekim günündeki kurda kalır; ekstre toplamı kurla oynamaz
  if tg_op = 'UPDATE' and new.statement_id is not null and new.due_date < current_date and old.expected_amount is not null
     and exists (select 1 from recurring_items where id = new.item_id and currency <> budget_base(budget_id)) then
    new.expected_amount := old.expected_amount;
    return new;
  end if;
  select * into it from recurring_items where id = new.item_id;
  if it.currency <> budget_base(it.budget_id) and new.actual_amount is null then
    new.expected_amount := coalesce(to_base(it.amount, it.currency, it.budget_id), new.expected_amount);
  end if;
  return new;
end $function$;

notify pgrst, 'reload schema';
