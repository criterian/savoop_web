-- Kart borcuna dahil taksitler: karta girilen toplam borç gelecek taksitleri de içerir. Bu borcun içindeki bir taksit
-- planı ayrıca girilince borç iki kez sayılmaz; taksitler devreden borçtan düşülür ve kendi ekstrelerine dağılır.
--  · installment_plans.in_card_debt: plan, karta girilen borcun içinde
--  · installment_plans.settled_before: bu tarihten önce kesilmiş ekstrelerdeki taksitler ödenmiş sayılır, üretilmez
--  · card_statements.carried_on: devreden borcun girildiği gün
-- Girilen tutar (carried_amount) değişmez; düşme v_statement_totals içinde hesaplanır.

alter table installment_plans
  add column in_card_debt boolean not null default false,
  add column settled_before date;
alter table card_statements add column carried_on date;
update card_statements set carried_on = (updated_at at time zone 'Europe/Istanbul')::date where carried_amount is not null;

create or replace view v_statement_totals with (security_invoker = true) as
select s.id as statement_id, s.budget_id, s.card_account_id, s.statement_date, s.due_date,
       coalesce(tx.total, 0)  as purchases,
       coalesce(ins.total, 0) as installments,
       coalesce(oc.total, 0)  as recurring,
       c.total,
       coalesce(s.min_payment, round(c.total * effective_min_payment_rate(s.card_account_id), 2)) as min_payment_estimate,
       coalesce(pay.total, 0) as paid,
       greatest(c.total - coalesce(pay.total, 0), 0) as remaining,
       ca.carried
  from card_statements s
  left join lateral (select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end) total
                       from transactions t
                      where t.statement_id = s.id and t.deleted_at is null and t.occurrence_id is null
                        and t.kind in ('expense', 'refund')) tx on true
  left join lateral (select sum(i.amount) total from installments i
                      where i.statement_id = s.id and i.status <> 'cancelled') ins on true
  left join lateral (select sum(coalesce(o.actual_amount, o.expected_amount)) total from recurring_occurrences o
                      where o.statement_id = s.id and o.status <> 'skipped') oc on true
  left join lateral (select sum(t.amount_base) total from transactions t
                      where t.statement_id = s.id and t.deleted_at is null and t.kind = 'card_payment') pay on true
  -- devreden borçtan, içinde olduğu işaretlenen ve bu ekstreden itibaren düşen taksitler çıkar
  cross join lateral (select greatest(coalesce(s.carried_amount, 0) - coalesce((
                         select sum(i.amount)
                           from installment_plans p
                           join installments i on i.plan_id = p.id and i.status <> 'cancelled'
                           join card_statements s2 on s2.id = i.statement_id
                          where s.carried_amount is not null and p.card_account_id = s.card_account_id
                            and p.in_card_debt and p.deleted_at is null and s2.statement_date >= s.statement_date), 0), 0) as carried) ca
  cross join lateral (select coalesce(s.imported_total,
                                      coalesce(tx.total, 0) + coalesce(ins.total, 0) + coalesce(oc.total, 0)
                                      + ca.carried) as total) c;

CREATE OR REPLACE FUNCTION set_card_balance(p_card uuid, p_last_total numeric DEFAULT NULL::numeric, p_last_min numeric DEFAULT NULL::numeric, p_open numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare bid uuid; sid uuid; prev record;
begin
  select budget_id into bid from credit_cards where account_id = p_card;
  if not found then raise exception 'kart bulunamadı'; end if;
  if not can_edit_budget(bid) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(p_last_total, 0) < 0 or coalesce(p_last_min, 0) < 0 or coalesce(p_open, 0) < 0 then
    raise exception 'tutar negatif olamaz';
  end if;
  if p_last_min is not null and p_last_total is null then raise exception 'asgari tutar için ekstre tutarı gerekli'; end if;
  if p_last_min > p_last_total then raise exception 'asgari tutar ekstre tutarından büyük olamaz'; end if;

  -- son kesilen ekstre: yalnızca tutar girildiyse oluşturulur
  select * into prev from card_cycle_for_date(p_card, current_date, -1);
  if nullif(p_last_total, 0) is not null then
    sid := ensure_statement(p_card, current_date, -1);
    update card_statements set imported_total = round(p_last_total, 2), min_payment = round(p_last_min, 2)
     where id = sid;
  else
    update card_statements set imported_total = null, min_payment = null
     where card_account_id = p_card and statement_date = prev.statement_date;
  end if;

  sid := ensure_statement(p_card, current_date);
  update card_statements
     set carried_on = case when nullif(p_open, 0) is null then null
                           when carried_amount is distinct from round(p_open, 2) then current_date
                           else coalesce(carried_on, current_date) end,
         carried_amount = round(nullif(p_open, 0), 2)
   where id = sid;

  -- ödenen tutar yeni toplamı karşılıyorsa durum güncellenir
  update card_statements s
     set status = case when t.remaining <= 0.005 and t.paid > 0 then 'paid'
                       when t.paid > 0 then 'partially_paid' else 'open' end::statement_status
    from v_statement_totals t
   where t.statement_id = s.id and s.card_account_id = p_card
     and s.statement_date in (prev.statement_date, (select statement_date from card_statements where id = sid));
end $function$;

CREATE OR REPLACE FUNCTION relink_card(p_card uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare p record; m record; nd date; sid uuid;
begin
  for m in select * from card_statements
            where card_account_id = p_card and (imported_total is not null or carried_amount is not null) loop
    select statement_date into nd
      from card_cycle_for_due_month(p_card, extract(year from m.original_due_date)::int, extract(month from m.original_due_date)::int);
    if nd is distinct from m.statement_date then
      sid := ensure_statement(p_card, nd);
      update card_statements
         set imported_total = coalesce(imported_total, m.imported_total), min_payment = coalesce(min_payment, m.min_payment),
             carried_amount = coalesce(carried_amount, m.carried_amount),
             carried_on = coalesce(carried_on, m.carried_on)
       where id = sid;
      update card_statements set imported_total = null, min_payment = null, carried_amount = null, carried_on = null where id = m.id;
    end if;
  end loop;

  update transactions set occurred_on = occurred_on
   where account_id = p_card and kind in ('expense', 'refund') and deleted_at is null;
  for p in select id from installment_plans where card_account_id = p_card and status <> 'cancelled' loop
    perform generate_installments(p.id);
  end loop;
  update recurring_occurrences o set statement_id = ensure_statement(p_card, o.due_date)
    from recurring_items i
   where i.id = o.item_id and i.account_id = p_card;
  update transactions t set statement_id = ensure_statement(p_card, t.occurred_on)
   where t.counter_account_id = p_card and t.kind = 'card_payment'
     and not exists (select 1 from card_statements s where s.id = t.statement_id);
  delete from card_statements s
   where s.card_account_id = p_card
     and s.imported_total is null and s.carried_amount is null
     and not exists (select 1 from transactions t where t.statement_id = s.id)
     and not exists (select 1 from installments i where i.statement_id = s.id)
     and not exists (select 1 from recurring_occurrences o where o.statement_id = s.id);
  perform ensure_statement(p_card, current_date);
end $function$;

CREATE OR REPLACE FUNCTION generate_installments(p_plan uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare p installment_plans; per numeric(14, 2); first_amt numeric(14, 2); i int; cy record; sid uuid;
begin
  select * into p from installment_plans where id = p_plan for update;
  if not found then raise exception 'plan bulunamadı: %', p_plan; end if;

  if p.entry_mode = 'total' then
    per := trunc(p.total_amount / p.installment_count, 2);
    first_amt := p.total_amount - per * (p.installment_count - 1);
  elsif p.entry_mode = 'monthly' then
    per := p.monthly_amount; first_amt := p.monthly_amount;
    update installment_plans set total_amount = p.monthly_amount * p.installment_count where id = p.id;
  end if;

  if p.entry_mode <> 'each' then
    delete from installments where plan_id = p.id and seq > p.installment_count;
  end if;

  for i in 1..p.installment_count loop
    select * into cy from card_cycle_for_date(p.card_account_id, p.purchase_date, p.defer_cycles + i - 1);
    -- önceden kesilmiş ekstredeki taksit ödenmiştir; bankanın tutarı girilmiş ekstrede ise dökümü için kalır
    if p.settled_before is not null and cy.statement_date < p.settled_before
       and not exists (select 1 from card_statements s where s.card_account_id = p.card_account_id
                          and s.statement_date = cy.statement_date and s.imported_total is not null) then
      delete from installments where plan_id = p.id and seq = i;
      continue;
    end if;
    sid := ensure_statement(p.card_account_id, p.purchase_date, p.defer_cycles + i - 1);

    if p.entry_mode = 'each' then
      update installments set statement_id = sid, due_date = cy.due_date
       where plan_id = p.id and seq = i;
    else
      insert into installments (budget_id, plan_id, seq, amount, statement_id, due_date)
      values (p.budget_id, p.id, i, case when i = 1 then first_amt else per end, sid, cy.due_date)
      on conflict (plan_id, seq) do update
        set amount = excluded.amount, statement_id = excluded.statement_id,
            due_date = excluded.due_date, updated_at = now();
    end if;
  end loop;
end $function$;

-- Plan için ödenmiş sayılma tarihi ve (devam eden taksitte) alışveriş tarihi.
-- p_current_seq: sıradaki (henüz kesilmemiş) ekstreye düşen taksitin numarası
create or replace function installment_start(p_card uuid, p_current_seq int, p_in_card_debt boolean,
                                             out purchase_date date, out settled_before date)
language plpgsql stable as $$
declare cy record;
begin
  if p_current_seq is not null then
    -- döngünün ortası: kesim günü biraz değişse de aynı döngüde kalır
    select * into cy from card_cycle_for_date(p_card, current_date, 1 - p_current_seq);
    purchase_date := cy.period_start + (cy.statement_date - cy.period_start) / 2;
  end if;
  if p_in_card_debt then
    settled_before := least(current_date, (select max(s.carried_on) from card_statements s where s.card_account_id = p_card));
  elsif p_current_seq is not null then
    settled_before := current_date;
  end if;
end $$;

drop function add_installment_plan(uuid, uuid, text, date, integer, numeric, numeric, integer, uuid);
CREATE OR REPLACE FUNCTION add_installment_plan(p_budget uuid, p_card uuid, p_description text, p_purchase_date date, p_count integer, p_total numeric DEFAULT NULL::numeric, p_monthly numeric DEFAULT NULL::numeric, p_defer_cycles integer DEFAULT 0, p_category uuid DEFAULT NULL::uuid, p_in_card_debt boolean DEFAULT false, p_current_seq integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
declare v_id uuid; st record; v_seq int := case when p_current_seq is not null then greatest(1, least(p_current_seq, p_count)) end;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_description), '') = '' then raise exception 'açıklama gerekli'; end if;
  if not exists (select 1 from credit_cards where account_id = p_card and budget_id = p_budget) then
    raise exception 'kart bu bütçeye ait değil';
  end if;
  if (p_total is null) = (p_monthly is null) then raise exception 'toplam ya da aylık tutardan biri girilmeli'; end if;
  if coalesce(p_total, p_monthly) <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;

  select * into st from installment_start(p_card, v_seq, coalesce(p_in_card_debt, false));
  insert into installment_plans (budget_id, card_account_id, category_id, description, purchase_date,
                                 total_amount, monthly_amount, installment_count, defer_cycles, entry_mode, created_by,
                                 in_card_debt, settled_before)
  values (p_budget, p_card, p_category, trim(p_description), coalesce(st.purchase_date, p_purchase_date),
          p_total, p_monthly, p_count, case when v_seq is null then p_defer_cycles else 0 end,
          case when p_total is not null then 'total'::plan_entry_mode else 'monthly' end, auth.uid(),
          coalesce(p_in_card_debt, false), st.settled_before)
  returning id into v_id;

  perform generate_installments(v_id);
  return v_id;
end $function$;

drop function update_installment_plan(uuid, uuid, text, date, integer, numeric, numeric, integer);
CREATE OR REPLACE FUNCTION update_installment_plan(p_plan uuid, p_card uuid, p_description text, p_purchase_date date, p_count integer, p_total numeric DEFAULT NULL::numeric, p_monthly numeric DEFAULT NULL::numeric, p_defer_cycles integer DEFAULT 0, p_in_card_debt boolean DEFAULT NULL::boolean, p_current_seq integer DEFAULT NULL::integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
declare p installment_plans; st record; v_debt boolean;
  v_seq int := case when p_current_seq is not null then greatest(1, least(p_current_seq, p_count)) end;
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

  -- eski istemci bu iki alanı göndermez: kayıtlı değer korunur
  v_debt := coalesce(p_in_card_debt, p.in_card_debt);
  select * into st from installment_start(p_card, v_seq, v_debt and not p.in_card_debt);
  update installment_plans
     set card_account_id = p_card, description = trim(p_description), purchase_date = coalesce(st.purchase_date, p_purchase_date),
         in_card_debt = v_debt, settled_before = coalesce(st.settled_before, p.settled_before),
         installment_count = p_count, total_amount = p_total, monthly_amount = p_monthly,
         defer_cycles = case when v_seq is null then p_defer_cycles else 0 end,
         entry_mode = case when p_total is not null then 'total'::plan_entry_mode else 'monthly' end
   where id = p_plan;
  delete from installments where plan_id = p_plan and seq > p_count;
  perform generate_installments(p_plan);
end $function$;

drop function installment_overview(uuid, date);
CREATE OR REPLACE FUNCTION installment_overview(p_budget uuid, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(id uuid, description text, card_account_id uuid, card_name text, purchase_date date, total_amount numeric, installment_count smallint, per_installment numeric, paid_count integer, remaining_amount numeric, next_due date, status plan_status, entry_mode plan_entry_mode, monthly_amount numeric, defer_cycles smallint, in_card_debt boolean)
 LANGUAGE sql
 STABLE
AS $function$
  select p.id, p.description, p.card_account_id, a.name, p.purchase_date, p.total_amount, p.installment_count,
         -- ilk taksit kuruş farkı taşıyabilir; ödenmiş taksitler üretilmediyse kalanlardan ilki
         (select i.amount from installments i where i.plan_id = p.id order by i.seq < least(2, p.installment_count), i.seq limit 1),
         -- ödenmiş sayılıp üretilmeyen taksitler de ödenenlere katılır
         (select (count(*) filter (where i.status <> 'cancelled' and i.due_date < p_today))::int + p.installment_count - count(*)::int
            from installments i where i.plan_id = p.id),
         (select coalesce(sum(i.amount), 0) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today),
         (select min(i.due_date) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today),
         p.status, p.entry_mode, p.monthly_amount, p.defer_cycles, p.in_card_debt
    from installment_plans p
    join accounts a on a.id = p.card_account_id
   where p.budget_id = p_budget and p.deleted_at is null
   order by (select min(i.due_date) from installments i where i.plan_id = p.id and i.status <> 'cancelled' and i.due_date >= p_today) nulls last,
            p.purchase_date desc;
$function$;

-- Kart borcu ve dökümü. debt: bütün taksitler dahil toplam · installment_debt: kesilmemiş ekstrelerdeki taksitler
-- entered_debt / entered_on: karta girilen devreden borç · included_installments: bu borcun içinde işaretlenen taksitler
drop function card_debts(uuid, date);
create function card_debts(p_budget uuid, p_today date default current_date)
returns table (card_id uuid, debt numeric, installment_debt numeric, entered_debt numeric, entered_on date, included_installments numeric)
language sql stable as $$
  select a.id,
         coalesce(sum(case
           when t.statement_date <= p_today then case when s.status = 'paid' then 0 else t.remaining end
           else x.open_debt end), 0),
         coalesce(sum(least(t.installments, x.open_debt)) filter (where t.statement_date > p_today), 0),
         max(s.carried_amount) filter (where t.statement_date > p_today),
         max(s.carried_on) filter (where t.statement_date > p_today),
         coalesce((select sum(i.amount) from installment_plans p
                     join installments i on i.plan_id = p.id and i.status <> 'cancelled'
                     join card_statements s2 on s2.id = i.statement_id
                    where p.card_account_id = a.id and p.in_card_debt and p.deleted_at is null and s2.statement_date > p_today), 0)
    from accounts a
    left join card_statements s on s.card_account_id = a.id
    left join v_statement_totals t on t.statement_id = s.id
    left join lateral (select sum(coalesce(o.actual_amount, o.expected_amount)) total from recurring_occurrences o
                        where o.statement_id = s.id and o.status <> 'skipped' and o.due_date <= p_today) oc on true
    left join lateral (select greatest(t.purchases + t.installments + t.carried + coalesce(oc.total, 0) - t.paid, 0) open_debt) x on true
   where a.budget_id = p_budget and a.kind = 'credit_card' and a.deleted_at is null
   group by a.id
$$;

-- Projeksiyon: devreden borcun taksitlere ayrılmayan kısmı (taksitler kendi satırında)
CREATE OR REPLACE FUNCTION budget_projection(p_budget uuid, p_periods integer DEFAULT 6, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(period_start date, period_end date, income numeric, fixed numeric, variable numeric, installments numeric, card_debt numeric, estimated_spending numeric, net numeric, planned_income numeric, planned_expense numeric, possible_net numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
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

    -- kart ekstreleri, son ödeme gününe göre: karttaki harcama / iadeler ve elle girilen borç
    -- (bankanın ekstre tutarı ya da devreden tutar). Taksit ve karta bağlı faturalar kendi satırlarında sayılır.
    -- Ekstreye yapılan ödemeler önce bu kısımdan düşülür. İlk dönemde son ödemesi geçmiş, ödenmemiş olanlar da girer.
    select coalesce(sum(greatest(
             case when s.imported_total is not null
                  then greatest(s.imported_total - t.installments - t.recurring, 0)
                  else t.purchases + t.carried end - t.paid, 0)), 0)
      into card_debt
      from card_statements s
      join v_statement_totals t on t.statement_id = s.id
     where s.budget_id = p_budget
       and (s.due_date between ps and pe or (k = 1 and s.due_date < ps));

    -- tahmini harcama (nakit / banka; kart harcamaları yukarıda ekstreyle); planlı kalemden doğan işlemler kategori gerçekleşenine katılmaz (aşağıda ayrıca sayılır)
    select coalesce(sum(greatest(
             category_estimate(p_budget, c.id, ps, p_today),
             case when p_today between ps and pe then coalesce((
               select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                 from transactions t
                where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                  and t.deleted_at is null and t.occurrence_id is null
                  and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                  and t.statement_id is null  -- kart harcaması ekstresinin son ödeme gününde sayılır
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

    net := income + planned_income - fixed - variable - installments - card_debt - estimated_spending - planned_expense;
    return next;
    ps := pe + 1;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION budget_projection_items(p_budget uuid, p_periods integer DEFAULT 6, p_today date DEFAULT CURRENT_DATE)
 RETURNS TABLE(period_start date, part text, title text, detail jsonb, due_date date, amount numeric)
 LANGUAGE plpgsql
 STABLE
AS $function$
declare b budgets; ps date; pe date; k int;
begin
  if not is_budget_member(p_budget) then raise exception 'bütçe bulunamadı'; end if;
  select * into b from budgets where id = p_budget;
  ps := (budget_period(b.period_start_day, p_today)).period_start;

  for k in 1..p_periods loop
    pe := (budget_period(b.period_start_day, ps)).period_end;

    -- düzenli gelir / sabit gider / fatura (karta bağlıysa ekstrenin son ödeme günü)
    return query
      select ps, case ri.kind when 'income' then 'income' when 'fixed_expense' then 'fixed' else 'variable' end,
             ri.name,
             jsonb_build_object('card', a.name, 'estimated', o.actual_amount is null and ri.kind = 'variable_expense',
                                'paid', o.status = 'paid'),
             coalesce(s.due_date, o.due_date), coalesce(o.actual_amount, o.expected_amount)
        from recurring_occurrences o
        join recurring_items ri on ri.id = o.item_id and ri.deleted_at is null
        left join card_statements s on s.id = o.statement_id
        left join accounts a on a.id = s.card_account_id
       where o.budget_id = p_budget and o.status <> 'skipped'
         and coalesce(s.due_date, o.due_date) between ps and pe;

    -- tek seferlik gelirler
    return query
      select ps, 'income', coalesce(nullif(t.description, ''), c.name, a.name), jsonb_build_object('oneOff', true, 'account', a.name),
             t.occurred_on, t.amount_base
        from transactions t
        join accounts a on a.id = t.account_id
        left join categories c on c.id = t.category_id
       where t.budget_id = p_budget and t.kind = 'income' and t.deleted_at is null and t.occurrence_id is null
         and t.occurred_on between ps and pe
         and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)
         and a.kind <> 'savings';

    -- taksitler
    return query
      select ps, 'installments', ip.description,
             jsonb_build_object('card', a.name, 'seq', i.seq, 'count', ip.installment_count + coalesce(ip.bonus_installments, 0)),
             i.due_date, i.amount
        from installments i
        join installment_plans ip on ip.id = i.plan_id
        join accounts a on a.id = ip.card_account_id
       where i.budget_id = p_budget and i.status <> 'cancelled' and i.due_date between ps and pe;

    -- kart ekstreleri (harcamalar + elle girilen borç; taksit ve faturalar yukarıda)
    return query
      select ps, 'card_debt', a.name,
             jsonb_build_object('statementDate', s.statement_date, 'purchases', t.purchases,
                                'manual', s.imported_total is not null or s.carried_amount is not null,
                                'paid', t.paid, 'overdue', s.due_date < ps),
             s.due_date, x.amount
        from card_statements s
        join v_statement_totals t on t.statement_id = s.id
        join accounts a on a.id = s.card_account_id
        cross join lateral (select greatest(
                 case when s.imported_total is not null
                      then greatest(s.imported_total - t.installments - t.recurring, 0)
                      else t.purchases + t.carried end - t.paid, 0) as amount) x
       where s.budget_id = p_budget and x.amount > 0
         and (s.due_date between ps and pe or (k = 1 and s.due_date < ps));

    -- tahmini harcama, kategori başına (nakit / banka; kart harcamaları ekstrede)
    return query
      select ps, 'estimated_spending', c.name,
             jsonb_build_object('estimate', e.estimate, 'spent', e.spent),
             null::date, greatest(e.estimate, e.spent)
        from categories c
        cross join lateral (select category_estimate(p_budget, c.id, ps, p_today) as estimate,
               case when p_today between ps and pe then coalesce((
                 select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                   from transactions t
                  where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                    and t.deleted_at is null and t.occurrence_id is null
                    and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                    and t.statement_id is null
                    and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)), 0)
               else 0 end as spent) e
       where c.budget_id = p_budget and c.kind = 'expense' and c.parent_id is null
         and c.include_in_estimate and c.deleted_at is null
         and greatest(e.estimate, e.spent) > 0;

    -- planlı kalemler; "belki"ler ayrı (net'e girmez)
    return query
      select ps,
             case when p.transaction_id is null and p.certainty = 'possible' then 'possible'
                  when p.kind = 'income' then 'planned_income' else 'planned_expense' end,
             p.name, jsonb_build_object('done', p.transaction_id is not null, 'income', p.kind = 'income'),
             planned_effective_date(p), coalesce(t.amount_base, p.amount)
        from planned_items p
        left join transactions t on t.id = p.transaction_id
       where p.budget_id = p_budget and planned_effective_date(p) between ps and pe;

    ps := pe + 1;
  end loop;
end $function$;

notify pgrst, 'reload schema';
