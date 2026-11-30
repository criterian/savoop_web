-- Taksitli alışveriş ve harcama girişi.

-- Düzeltme: kart silinince taksit planları ve karttaki işlemler de silinsin
-- (önceden yabancı anahtar silmeyi engelliyordu).
alter table installment_plans drop constraint installment_plans_card_account_id_fkey,
  add constraint installment_plans_card_account_id_fkey
  foreign key (card_account_id) references credit_cards (account_id) on delete cascade;
alter table transactions drop constraint transactions_account_id_fkey,
  add constraint transactions_account_id_fkey
  foreign key (account_id) references accounts (id) on delete cascade;
alter table transactions drop constraint transactions_counter_account_id_fkey,
  add constraint transactions_counter_account_id_fkey
  foreign key (counter_account_id) references accounts (id) on delete cascade;

-- Kartla yapılmayan harcama/gelir için bütçenin "Banka / nakit" hesabı (yoksa açılır)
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

-- Taksitli alışveriş. Tutar ya toplam (p_total) ya aylık (p_monthly) verilir.
-- Taksitler kartın ekstrelerine dağıtılır; ilk taksit alışverişin düştüğü ekstreye
-- (ertelemeli ise N ekstre sonrasına) yazılır.
create or replace function add_installment_plan(
  p_budget uuid, p_card uuid, p_description text, p_purchase_date date, p_count int,
  p_total numeric default null, p_monthly numeric default null,
  p_defer_cycles int default 0, p_category uuid default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_description), '') = '' then raise exception 'açıklama gerekli'; end if;
  if not exists (select 1 from credit_cards where account_id = p_card and budget_id = p_budget) then
    raise exception 'kart bu bütçeye ait değil';
  end if;
  if (p_total is null) = (p_monthly is null) then raise exception 'toplam ya da aylık tutardan biri girilmeli'; end if;
  if coalesce(p_total, p_monthly) <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;

  insert into installment_plans (budget_id, card_account_id, category_id, description, purchase_date,
                                 total_amount, monthly_amount, installment_count, defer_cycles, entry_mode, created_by)
  values (p_budget, p_card, p_category, trim(p_description), p_purchase_date,
          p_total, p_monthly, p_count, p_defer_cycles,
          case when p_total is not null then 'total'::plan_entry_mode else 'monthly' end, auth.uid())
  returning id into v_id;

  perform generate_installments(v_id);
  return v_id;
end $$;

-- Taksit planları: ilerleme ve kalan
create or replace function installment_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, description text, card_account_id uuid, card_name text, purchase_date date,
               total_amount numeric, installment_count smallint, per_installment numeric,
               paid_count int, remaining_amount numeric, next_due date, status plan_status)
language sql stable as $$
  select p.id, p.description, p.card_account_id, a.name, p.purchase_date, p.total_amount, p.installment_count,
         (select i.amount from installments i where i.plan_id = p.id and i.seq = least(2, p.installment_count)),
         (select count(*)::int from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date < p_today),
         (select coalesce(sum(i.amount), 0) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today),
         (select min(i.due_date) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today),
         p.status
    from installment_plans p
    join accounts a on a.id = p.card_account_id
   where p.budget_id = p_budget and p.deleted_at is null
   order by (select min(i.due_date) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today) nulls last,
            p.purchase_date desc;
$$;

-- Tek seferlik harcama / iade / gelir. Hesap verilmezse "Banka / nakit".
-- Karttan yapılan harcama tetikleyiciyle doğru ekstreye bağlanır.
create or replace function add_transaction(
  p_budget uuid, p_kind txn_kind, p_amount numeric, p_occurred_on date default current_date,
  p_account uuid default null, p_category uuid default null, p_description text default null
) returns uuid
language plpgsql as $$
declare v_id uuid; v_account uuid; v_cur char(3); v_base char(3);
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_kind not in ('expense', 'refund', 'income') then raise exception 'bu işlem türü buradan eklenemez'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;

  v_account := coalesce(p_account, default_cash_account(p_budget));
  select a.currency, b.base_currency into v_cur, v_base
    from accounts a join budgets b on b.id = a.budget_id
   where a.id = v_account and a.budget_id = p_budget;
  if v_cur is null then raise exception 'hesap bu bütçeye ait değil'; end if;
  if v_cur <> v_base then raise exception 'döviz hesabı için kur desteği henüz yok'; end if;
  if p_category is not null and not exists (select 1 from categories where id = p_category and budget_id = p_budget) then
    raise exception 'kategori bu bütçeye ait değil';
  end if;

  insert into transactions (budget_id, account_id, category_id, kind, occurred_on, amount, currency, amount_base,
                            description, created_by)
  values (p_budget, v_account, p_category, p_kind, p_occurred_on, p_amount, v_cur, p_amount,
          nullif(trim(p_description), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;
