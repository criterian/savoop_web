-- Düzenleme: kart, düzenli kalem, harcama, taksit, bütçe ayarları.
-- Tarih kuralını etkileyen değişikliklerde (kart günleri, ödeme günü) bağlı kayıtlar yeniden hesaplanır.

-- Tekrar üretimine başlangıç sınırı (p_from): düzenlemede geçmiş aylar için yeni satır üretilmesin
drop function if exists generate_occurrences(uuid, date);
create function generate_occurrences(p_item uuid, p_until date, p_from date default null) returns void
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
    m := (m + interval '1 month')::date;
  end loop;
end $$;

-- Kartın günleri değişince: harcamalar, taksitler ve karttaki faturalar doğru ekstreye yeniden bağlanır;
-- boş kalan ve ödemesi olmayan eski ekstreler silinir.
create or replace function relink_card(p_card uuid) returns void
language plpgsql as $$
declare p record;
begin
  -- harcama / iade: tetikleyici occurred_on güncellenince ekstreyi yeniden atar
  update transactions set occurred_on = occurred_on
   where account_id = p_card and kind in ('expense', 'refund') and deleted_at is null;
  for p in select id from installment_plans where card_account_id = p_card and status <> 'cancelled' loop
    perform generate_installments(p.id);
  end loop;
  update recurring_occurrences o set statement_id = ensure_statement(p_card, o.due_date)
    from recurring_items i
   where i.id = o.item_id and i.account_id = p_card;
  -- ödeme kayıtları: ödenen ekstre artık yoksa en yakın ekstreye taşınır
  update transactions t set statement_id = ensure_statement(p_card, t.occurred_on)
   where t.counter_account_id = p_card and t.kind = 'card_payment'
     and not exists (select 1 from card_statements s where s.id = t.statement_id);
  delete from card_statements s
   where s.card_account_id = p_card
     and not exists (select 1 from transactions t where t.statement_id = s.id)
     and not exists (select 1 from installments i where i.statement_id = s.id)
     and not exists (select 1 from recurring_occurrences o where o.statement_id = s.id);
  perform ensure_statement(p_card, current_date);
end $$;

create or replace function update_card(
  p_card uuid, p_name text, p_due_day int, p_statement_day int default null,
  p_credit_limit numeric default null, p_last4 text default null, p_min_payment_rate numeric default null
) returns void
language plpgsql as $$
declare c credit_cards;
begin
  select * into c from credit_cards where account_id = p_card;
  if not found then raise exception 'kart bulunamadı'; end if;
  if not can_edit_budget(c.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'kart adı gerekli'; end if;

  update accounts set name = trim(p_name) where id = p_card;
  update credit_cards
     set due_day = p_due_day, statement_day = p_statement_day, credit_limit = p_credit_limit,
         last4 = nullif(trim(p_last4), ''), min_payment_rate = p_min_payment_rate
   where account_id = p_card;
  if c.due_day is distinct from p_due_day or c.statement_day is distinct from p_statement_day then
    perform relink_card(p_card);
  end if;
end $$;

-- Düzenli kalem. Gün, süre ya da hesap değişirse bugünden sonraki planlı (tutarı girilmemiş)
-- tekrarlar silinip yeniden üretilir; geçmiş ve tutarı girilmiş tekrarlar korunur.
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

  update recurring_items
     set name = trim(p_name), amount = p_amount, day_of_month = p_day_of_month,
         months_count = p_months_count, account_id = case when kind = 'income' then null else p_account end
   where id = p_item;

  select greatest(coalesce(max(due_date), current_date), (current_date + interval '12 months')::date)
    into v_until from recurring_occurrences where item_id = p_item;

  if it.day_of_month is distinct from p_day_of_month or it.months_count is distinct from p_months_count
     or it.account_id is distinct from p_account then
    delete from recurring_occurrences
     where item_id = p_item and due_date >= current_date and status = 'planned' and actual_amount is null;
  end if;
  perform generate_occurrences(p_item, v_until, current_date);
  -- süre kısaldıysa fazladan kalan planlı tekrarlar
  if p_months_count is not null then
    delete from recurring_occurrences
     where item_id = p_item and status = 'planned' and actual_amount is null
       and due_date >= (date_trunc('month', it.start_date) + make_interval(months => p_months_count))::date;
  end if;
end $$;

create or replace function update_transaction(
  p_id uuid, p_kind txn_kind, p_amount numeric, p_occurred_on date,
  p_account uuid default null, p_category uuid default null, p_description text default null
) returns void
language plpgsql as $$
declare t transactions; v_account uuid; v_cur char(3); v_base char(3);
begin
  select * into t from transactions where id = p_id;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(t.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if t.kind not in ('expense', 'refund', 'income') or p_kind not in ('expense', 'refund', 'income') then
    raise exception 'bu işlem türü buradan düzenlenemez';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;

  v_account := coalesce(p_account, default_cash_account(t.budget_id));
  select a.currency, b.base_currency into v_cur, v_base
    from accounts a join budgets b on b.id = a.budget_id where a.id = v_account and a.budget_id = t.budget_id;
  if v_cur is null then raise exception 'hesap bu bütçeye ait değil'; end if;
  if v_cur <> v_base then raise exception 'döviz hesabı için kur desteği henüz yok'; end if;

  update transactions
     set kind = p_kind, amount = p_amount, amount_base = p_amount, currency = v_cur,
         occurred_on = p_occurred_on, account_id = v_account, category_id = p_category,
         description = nullif(trim(p_description), ''),
         statement_id = case when v_account = t.account_id then statement_id end
   where id = p_id;
end $$;

-- Taksit planı: alanlar güncellenir, taksitler yeniden üretilir
create or replace function update_installment_plan(
  p_plan uuid, p_card uuid, p_description text, p_purchase_date date, p_count int,
  p_total numeric default null, p_monthly numeric default null, p_defer_cycles int default 0
) returns void
language plpgsql as $$
declare p installment_plans;
begin
  select * into p from installment_plans where id = p_plan;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(p.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_description), '') = '' then raise exception 'açıklama gerekli'; end if;
  if not exists (select 1 from credit_cards where account_id = p_card and budget_id = p.budget_id) then
    raise exception 'kart bu bütçeye ait değil';
  end if;
  if (p_total is null) = (p_monthly is null) then raise exception 'toplam ya da aylık tutardan biri girilmeli'; end if;
  if coalesce(p_total, p_monthly) <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;

  update installment_plans
     set card_account_id = p_card, description = trim(p_description), purchase_date = p_purchase_date,
         installment_count = p_count, total_amount = p_total, monthly_amount = p_monthly,
         defer_cycles = p_defer_cycles,
         entry_mode = case when p_total is not null then 'total'::plan_entry_mode else 'monthly' end
   where id = p_plan;
  delete from installments where plan_id = p_plan and seq > p_count;
  perform generate_installments(p_plan);
end $$;

-- Taksit listesine düzenleme için gereken alanlar
drop function if exists installment_overview(uuid, date);
create function installment_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, description text, card_account_id uuid, card_name text, purchase_date date,
               total_amount numeric, installment_count smallint, per_installment numeric,
               paid_count int, remaining_amount numeric, next_due date, status plan_status,
               entry_mode plan_entry_mode, monthly_amount numeric, defer_cycles smallint)
language sql stable as $$
  select p.id, p.description, p.card_account_id, a.name, p.purchase_date, p.total_amount, p.installment_count,
         (select i.amount from installments i where i.plan_id = p.id and i.seq = least(2, p.installment_count)),
         (select count(*)::int from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date < p_today),
         (select coalesce(sum(i.amount), 0) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today),
         (select min(i.due_date) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today),
         p.status, p.entry_mode, p.monthly_amount, p.defer_cycles
    from installment_plans p
    join accounts a on a.id = p.card_account_id
   where p.budget_id = p_budget and p.deleted_at is null
   order by (select min(i.due_date) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today) nulls last,
            p.purchase_date desc;
$$;

-- Bütçe adı ve ay devir günü (yalnızca sahip / düzenleyici)
create or replace function update_budget_settings(p_budget uuid, p_name text, p_period_start_day int) returns void
language plpgsql as $$
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'bütçe adı gerekli'; end if;
  if p_period_start_day not between 1 and 31 then raise exception 'devir günü 1 ile 31 arasında olmalı'; end if;
  update budgets set name = trim(p_name), period_start_day = p_period_start_day where id = p_budget;
end $$;
