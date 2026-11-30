-- Kart, gelir ve fatura girişi: istemciler bu fonksiyonları çağırır, böylece
-- hesap + kart satırı ya da kalem + tekrarları tek işlemde ve aynı kurallarla oluşur.
-- Fonksiyonlar çağıranın yetkisiyle çalışır (RLS geçerli): yalnızca owner/editor yazabilir.

-- Kredi kartı: accounts + credit_cards. İçinde bulunulan döngünün ekstresi de açılır,
-- böylece kesim ve son ödeme tarihi hemen "Yaklaşan ödemeler"de görünür.
create or replace function add_card(
  p_budget uuid, p_name text, p_due_day int,
  p_statement_day int default null, p_credit_limit numeric default null,
  p_last4 text default null, p_min_payment_rate numeric default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'kart adı gerekli'; end if;

  insert into accounts (budget_id, kind, name, sort_order)
  values (p_budget, 'credit_card', trim(p_name),
          (select coalesce(max(sort_order), 0) + 1 from accounts where budget_id = p_budget))
  returning id into v_id;

  insert into credit_cards (account_id, budget_id, due_day, statement_day, credit_limit, last4, min_payment_rate)
  values (v_id, p_budget, p_due_day, p_statement_day, p_credit_limit, nullif(trim(p_last4), ''), p_min_payment_rate);

  perform ensure_statement(v_id, current_date);
  return v_id;
end $$;

-- Gelir / sabit gider / değişken fatura. Önümüzdeki 12 ayın tekrarları hemen üretilir.
-- Değişken faturada tutar ilk tahmindir; gerçek tutarlar girildikçe son 3 ayın ortalaması kullanılır.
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

  -- Bu ayın ödeme günü başlangıçtan önceyse ilk tekrar gelecek ay olur (geçmiş tarihli tekrar üretilmez)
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

-- Ekran listesi için: kalem + bir sonraki tekrarı
create or replace function recurring_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, kind recurring_kind, name text, amount numeric, day_of_month smallint,
               account_id uuid, account_name text, months_count smallint, start_date date,
               next_due date, next_amount numeric, remaining int)
language sql stable as $$
  select ri.id, ri.kind, ri.name, ri.amount, ri.day_of_month, ri.account_id, a.name, ri.months_count, ri.start_date,
         n.due_date, coalesce(n.actual_amount, n.expected_amount),
         (select count(*)::int from recurring_occurrences o
           where o.item_id = ri.id and o.due_date >= p_today and o.status = 'planned')
    from recurring_items ri
    left join accounts a on a.id = ri.account_id
    left join lateral (
      select o.due_date, o.actual_amount, o.expected_amount from recurring_occurrences o
       where o.item_id = ri.id and o.due_date >= p_today and o.status = 'planned'
       order by o.due_date limit 1) n on true
   where ri.budget_id = p_budget and ri.deleted_at is null and ri.is_active
   order by case ri.kind when 'income' then 0 when 'fixed_expense' then 1 else 2 end, ri.day_of_month, ri.name;
$$;
