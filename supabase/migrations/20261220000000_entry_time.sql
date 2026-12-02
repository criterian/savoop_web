-- Kayıt saati: taksitli alışveriş, kişisel borç ve ödemesi, planlı kalem ve bunlardan / transferlerden doğan hesap hareketleri.
-- Fonksiyon imzalarını değiştirmemek için saat, isteğin "x-entry-time: SS:DD" başlığından okunur
-- (PostgREST başlıkları request.headers ayarına koyar). Başlık yoksa saat boş kalır, düzenlemede eski saat korunur.

alter table installment_plans add column purchase_time time;
alter table personal_debts    add column issued_time   time;
alter table planned_items     add column due_time      time;
alter table debt_payments     add column paid_time     time;

create or replace function entry_time_from_request() returns time
language plpgsql stable as $$
declare v text;
begin
  v := nullif(current_setting('request.headers', true), '')::json ->> 'x-entry-time';
  if v ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return v::time; end if;
  return null;
exception when others then
  return null;
end $$;

create or replace function stamp_entry_time() returns trigger
language plpgsql as $$
declare v time := entry_time_from_request();
begin
  if v is null then return new; end if;
  case tg_table_name
    when 'transactions' then
      -- Harcama formu saati kendi parametresiyle yazar; burada yalnızca boşsa doldurulur
      if tg_op = 'INSERT' and new.occurred_time is null then new.occurred_time := v; end if;
    when 'installment_plans' then new.purchase_time := v;
    when 'personal_debts' then new.issued_time := v;
    when 'planned_items' then new.due_time := v;
    when 'debt_payments' then new.paid_time := v;
  end case;
  return new;
end $$;

create trigger transactions_entry_time before insert on transactions
  for each row execute function stamp_entry_time();
create trigger installment_plans_entry_time before insert or update on installment_plans
  for each row execute function stamp_entry_time();
create trigger personal_debts_entry_time before insert or update on personal_debts
  for each row execute function stamp_entry_time();
create trigger debt_payments_entry_time before insert or update on debt_payments
  for each row execute function stamp_entry_time();
create trigger planned_items_entry_time before insert or update on planned_items
  for each row execute function stamp_entry_time();
