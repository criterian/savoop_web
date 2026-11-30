-- Fatura / düzenli ödeme / gelir tekrarlarında gerçek tutar ve durum.
-- Gerçek tutar girilince tahminin yerini alır; değişken faturaların gelecek tahminleri
-- (son 3 gerçek tutarın ortalaması) hemen tazelenir.

-- Kalemin planlanan gelecek tekrarlarının tahminlerini tazeler
create or replace function refresh_item_estimates(p_item uuid) returns void
language plpgsql as $$
declare v_until date;
begin
  select max(due_date) into v_until from recurring_occurrences where item_id = p_item;
  if v_until is not null then perform generate_occurrences(p_item, v_until); end if;
end $$;

-- Tutarı kaydet. p_paid: ödendi / geldi olarak işaretle (karttan ödenenler ekstreyle ödenir,
-- onlarda yalnızca tutar güncellenir).
create or replace function set_occurrence_amount(p_occurrence uuid, p_amount numeric, p_paid boolean default true)
returns void
language plpgsql as $$
declare o recurring_occurrences;
begin
  select * into o from recurring_occurrences where id = p_occurrence;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(o.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'tutar sıfır ya da daha büyük olmalı'; end if;

  update recurring_occurrences
     set actual_amount = round(p_amount, 2),
         status = case when p_paid and statement_id is null then 'paid'::occurrence_status else status end
   where id = p_occurrence;
  perform refresh_item_estimates(o.item_id);
end $$;

-- Bu ay yok (ör. o ay fatura gelmedi): projeksiyondan ve yaklaşanlardan düşer
create or replace function skip_occurrence(p_occurrence uuid) returns void
language plpgsql as $$
declare o recurring_occurrences;
begin
  select * into o from recurring_occurrences where id = p_occurrence;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(o.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  update recurring_occurrences set status = 'skipped', actual_amount = null where id = p_occurrence;
  perform refresh_item_estimates(o.item_id);
end $$;

-- Geri al: tahmine ve "planlandı" durumuna döner
create or replace function reset_occurrence(p_occurrence uuid) returns void
language plpgsql as $$
declare o recurring_occurrences;
begin
  select * into o from recurring_occurrences where id = p_occurrence;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(o.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  update recurring_occurrences set status = 'planned', actual_amount = null where id = p_occurrence;
  perform refresh_item_estimates(o.item_id);
end $$;

-- Yakın tarihli tekrarlar: son 45 gün ve önümüzdeki 35 gün.
-- phase: upcoming · due (bugün ya da 7 gün içinde) · overdue · done (ödendi/geldi) · skipped
create or replace function occurrence_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, item_id uuid, kind recurring_kind, name text, account_name text, on_card boolean,
               due_date date, expected_amount numeric, actual_amount numeric, estimate_method estimate_method,
               phase text)
language sql stable as $$
  select o.id, i.id, i.kind, i.name, a.name, o.statement_id is not null, o.due_date,
         o.expected_amount, o.actual_amount, i.estimate_method,
         case when o.status = 'skipped' then 'skipped'
              when o.status = 'paid' or (o.statement_id is not null and o.actual_amount is not null) then 'done'
              when o.due_date < p_today then 'overdue'
              when o.due_date <= p_today + 7 then 'due'
              else 'upcoming' end
    from recurring_occurrences o
    join recurring_items i on i.id = o.item_id and i.deleted_at is null
    left join accounts a on a.id = i.account_id
   where o.budget_id = p_budget
     and o.due_date <= p_today + 35
     and o.due_date >= p_today - 45
   order by o.due_date, i.name;
$$;
