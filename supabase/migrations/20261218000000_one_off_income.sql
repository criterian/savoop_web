-- Tek seferlik (düzensiz) gelir: ikramiye, hediye, satış, serbest iş ödemesi gibi.
-- * add_transaction / update_transaction: gelir kredi kartına yazılamaz; kategori verilirse gelir kategorisi olmalı
-- * budget_projection: düzenli gelir ya da planlı kalemle eşleşmeyen gelirler, gerçekleştiği dönemin gelirine eklenir

create or replace function check_txn_target(p_budget uuid, p_kind txn_kind, p_account uuid, p_category uuid)
returns void
language plpgsql stable as $$
begin
  if p_kind = 'income' and exists (select 1 from accounts where id = p_account and kind = 'credit_card') then
    raise exception 'gelir kredi kartına yazılamaz; bir banka ya da nakit hesabı seç';
  end if;
  if p_category is not null and not exists (
       select 1 from categories where id = p_category and budget_id = p_budget
          and kind = (case when p_kind = 'income' then 'income' else 'expense' end)::category_kind) then
    raise exception '%', case when p_kind = 'income' then 'gelir için bir gelir kategorisi seçilmeli' else 'harcama için bir gider kategorisi seçilmeli' end;
  end if;
end $$;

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
  perform check_txn_target(p_budget, p_kind, v_account, p_category);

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
  perform check_txn_target(t.budget_id, p_kind, v_account, p_category);

  update transactions
     set kind = p_kind, amount = p_amount, currency = v_cur,
         occurred_on = p_occurred_on, occurred_time = date_trunc('minute', p_occurred_time)::time, account_id = v_account, category_id = p_category,
         description = nullif(trim(p_description), ''),
         statement_id = case when v_account = t.account_id then statement_id end
   where id = p_id;
end $$;

create or replace function budget_projection(p_budget uuid, p_periods int default 6, p_today date default current_date)
returns table (period_start date, period_end date,
               income numeric, fixed numeric, variable numeric,
               installments numeric, estimated_spending numeric, net numeric,
               planned_income numeric, planned_expense numeric, possible_net numeric)
language plpgsql stable as $$
declare b budgets; ps date; pe date; k int;
begin
  select * into b from budgets where id = p_budget;
  ps := (budget_period(b.period_start_day, p_today)).period_start;

  for k in 1..p_periods loop
    pe := (budget_period(b.period_start_day, ps)).period_end;
    period_start := ps; period_end := pe;

    select coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'income'), 0),
           coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'fixed_expense'), 0),
           coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'variable_expense'), 0)
      into income, fixed, variable
      from recurring_occurrences o
      join recurring_items ri on ri.id = o.item_id and ri.deleted_at is null
      left join card_statements s on s.id = o.statement_id
     where o.budget_id = p_budget and o.status <> 'skipped'
       and coalesce(s.due_date, o.due_date) between ps and pe;

    -- tek seferlik gelirler: düzenli gelir ödemesi ya da planlı kalemden doğmayan gelir işlemleri
    income := income + coalesce((
      select sum(t.amount_base) from transactions t
       where t.budget_id = p_budget and t.kind = 'income' and t.deleted_at is null and t.occurrence_id is null
         and t.occurred_on between ps and pe
         and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)
         -- vadeli hesaba işleyen faiz harcanabilir nakit değil
         and not exists (select 1 from accounts a where a.id = t.account_id and a.kind = 'savings')), 0);

    select coalesce(sum(i.amount), 0) into installments
      from installments i
     where i.budget_id = p_budget and i.status <> 'cancelled'
       and i.due_date between ps and pe;

    -- tahmini harcama; planlı kalemden doğan işlemler kategori gerçekleşenine katılmaz (aşağıda ayrıca sayılır)
    select coalesce(sum(greatest(
             category_estimate(p_budget, c.id, ps, p_today),
             case when p_today between ps and pe then coalesce((
               select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                 from transactions t
                where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                  and t.deleted_at is null and t.occurrence_id is null
                  and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                  and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)), 0)
             else 0 end)), 0)
      into estimated_spending
      from categories c
     where c.budget_id = p_budget and c.kind = 'expense' and c.parent_id is null
       and c.include_in_estimate and c.deleted_at is null;

    -- planlı kalemler: gerçekleşenler gerçek tutarla, beklenenler planlı tutarla; "belki"ler net'e girmez
    select coalesce(sum(coalesce(t.amount_base, p.amount)) filter (where p.kind = 'income' and (p.transaction_id is not null or p.certainty = 'expected')), 0),
           coalesce(sum(coalesce(t.amount_base, p.amount)) filter (where p.kind = 'expense' and (p.transaction_id is not null or p.certainty = 'expected')), 0),
           coalesce(sum(case p.kind when 'income' then p.amount else -p.amount end)
                    filter (where p.transaction_id is null and p.certainty = 'possible'), 0)
      into planned_income, planned_expense, possible_net
      from planned_items p
      left join transactions t on t.id = p.transaction_id
     where p.budget_id = p_budget and planned_effective_date(p) between ps and pe;

    net := income + planned_income - fixed - variable - installments - estimated_spending - planned_expense;
    return next;
    ps := pe + 1;
  end loop;
end $$;


notify pgrst, 'reload schema';
