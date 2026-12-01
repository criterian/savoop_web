-- Faz 3: dönemsel (3/6/12 ayda bir) düzenli kalemler, tek seferlik planlı gider/gelir
-- ("muhtemel harcamalar", düzensiz gelirler).

-- ---------------------------------------------------------------------------
-- Dönemsel düzenli kalemler
-- ---------------------------------------------------------------------------
alter table recurring_items
  add column interval_months smallint not null default 1 check (interval_months in (1, 2, 3, 4, 6, 12));

comment on column recurring_items.interval_months is 'kaç ayda bir: 1 aylık, 3 üç ayda bir, 12 yıllık';
comment on column recurring_items.months_count is 'toplam kaç kez tekrarlanacağı (aylıkta ay sayısı); boşsa süresiz';

-- İlk tekrar start_date'in ayında; sonra interval_months adımlarla
create or replace function generate_occurrences(p_item uuid, p_until date, p_from date default null) returns void
language plpgsql as $$
declare it recurring_items; cn char(2); m date; d date; last_month date; n int := 0; is_card boolean;
begin
  select * into it from recurring_items where id = p_item;
  select country into cn from budgets where id = it.budget_id;
  is_card := exists (select 1 from credit_cards where account_id = it.account_id);

  last_month := coalesce(it.end_date,
                         (date_trunc('month', it.start_date)
                          + make_interval(months => (coalesce(it.months_count, 1200) - 1) * it.interval_months))::date);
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
    m := (m + make_interval(months => it.interval_months))::date;
  end loop;
end $$;

-- Yeni parametre eklendiği için eski imzalar kaldırılır (PostgREST'te belirsizlik olmasın)
drop function if exists add_recurring(uuid, recurring_kind, text, numeric, int, date, int, uuid, uuid, boolean);
create function add_recurring(
  p_budget uuid, p_kind recurring_kind, p_name text, p_amount numeric, p_day_of_month int,
  p_start_date date default current_date, p_months_count int default null,
  p_account uuid default null, p_category uuid default null,
  p_shift_to_business_day boolean default false, p_interval_months int default 1
) returns uuid
language plpgsql as $$
declare v_id uuid;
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

  if clamp_day(extract(year from p_start_date)::int, extract(month from p_start_date)::int, p_day_of_month) < p_start_date then
    p_start_date := (date_trunc('month', p_start_date) + interval '1 month')::date;
  end if;

  insert into recurring_items (budget_id, kind, name, amount, estimate_method, day_of_month, start_date,
                               months_count, account_id, category_id, shift_to_business_day, interval_months)
  values (p_budget, p_kind, trim(p_name), p_amount,
          case when p_kind = 'variable_expense' then 'avg3'::estimate_method else 'fixed' end,
          p_day_of_month, p_start_date, p_months_count, p_account, p_category, p_shift_to_business_day,
          coalesce(p_interval_months, 1))
  returning id into v_id;

  -- dönemsel kalemlerde en az iki tekrar görünsün
  perform generate_occurrences(v_id, (p_start_date + make_interval(months => greatest(12, 2 * coalesce(p_interval_months, 1))))::date);
  return v_id;
end $$;

drop function if exists update_recurring(uuid, text, numeric, int, int, uuid);
create function update_recurring(
  p_item uuid, p_name text, p_amount numeric, p_day_of_month int,
  p_months_count int default null, p_account uuid default null,
  p_interval_months int default null, p_start_date date default null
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

  -- dönemsel kalemde başlangıç (ilk tekrar) değişebilir; günü geçmişse sonraki aya kayar
  v_start := coalesce(p_start_date, it.start_date);
  if p_start_date is not null and
     clamp_day(extract(year from v_start)::int, extract(month from v_start)::int, p_day_of_month) < v_start then
    v_start := (date_trunc('month', v_start) + interval '1 month')::date;
  end if;

  update recurring_items
     set name = trim(p_name), amount = p_amount, day_of_month = p_day_of_month,
         months_count = p_months_count, account_id = p_account,
         interval_months = v_interval, start_date = v_start
   where id = p_item;

  select greatest(coalesce(max(due_date), current_date),
                  (current_date + make_interval(months => greatest(12, 2 * v_interval)))::date)
    into v_until from recurring_occurrences where item_id = p_item;

  if it.day_of_month is distinct from p_day_of_month or it.months_count is distinct from p_months_count
     or it.account_id is distinct from p_account or it.interval_months is distinct from v_interval
     or it.start_date is distinct from v_start then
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

drop function if exists recurring_overview(uuid, date);
create function recurring_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, kind recurring_kind, name text, amount numeric, day_of_month smallint,
               account_id uuid, account_name text, months_count smallint, start_date date,
               next_due date, next_amount numeric, remaining int, interval_months smallint)
language sql stable as $$
  select ri.id, ri.kind, ri.name, ri.amount, ri.day_of_month, ri.account_id, a.name, ri.months_count, ri.start_date,
         n.due_date, coalesce(n.actual_amount, n.expected_amount),
         (select count(*)::int from recurring_occurrences o
           where o.item_id = ri.id and o.due_date >= p_today and o.status = 'planned'),
         ri.interval_months
    from recurring_items ri
    left join accounts a on a.id = ri.account_id
    left join lateral (
      select o.due_date, o.actual_amount, o.expected_amount from recurring_occurrences o
       where o.item_id = ri.id and o.due_date >= p_today and o.status = 'planned'
       order by o.due_date limit 1) n on true
   where ri.budget_id = p_budget and ri.deleted_at is null and ri.is_active
     and not exists (select 1 from loans l where l.recurring_item_id = ri.id)
   order by case ri.kind when 'income' then 0 when 'fixed_expense' then 1 else 2 end, ri.interval_months, ri.day_of_month, ri.name;
$$;

-- ---------------------------------------------------------------------------
-- Tek seferlik planlı gider / gelir
-- ---------------------------------------------------------------------------
create type planned_certainty as enum ('expected', 'possible');  -- expected: bekleniyor (hesaba katılır) · possible: belki (senaryo)

create table planned_items (
  id             uuid primary key default gen_random_uuid(),
  budget_id      uuid not null references budgets (id) on delete cascade,
  kind           category_kind not null,                 -- expense | income
  name           text not null check (trim(name) <> ''),
  amount         numeric(14, 2) not null check (amount > 0),
  due_date       date not null,
  certainty      planned_certainty not null default 'expected',
  account_id     uuid references accounts (id) on delete set null,
  category_id    uuid references categories (id) on delete set null,
  note           text,
  -- gerçekleşince oluşturulan işlem; işlem silinirse kalem yeniden planlı olur
  transaction_id uuid unique references transactions (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index planned_items_budget_due on planned_items (budget_id, due_date);
create trigger planned_items_updated before update on planned_items for each row execute function set_updated_at();

alter table planned_items enable row level security;
create policy planned_items_read on planned_items for select using (is_budget_member(budget_id));
create policy planned_items_insert on planned_items for insert with check (can_edit_budget(budget_id));
create policy planned_items_update on planned_items for update using (can_edit_budget(budget_id)) with check (can_edit_budget(budget_id));
create policy planned_items_delete on planned_items for delete using (can_edit_budget(budget_id));

create function check_planned_refs(p_budget uuid, p_kind category_kind, p_account uuid, p_category uuid) returns void
language plpgsql stable as $$
begin
  if p_account is not null and not exists (select 1 from accounts where id = p_account and budget_id = p_budget) then
    raise exception 'hesap bu bütçeye ait değil';
  end if;
  if p_kind = 'income' and exists (select 1 from credit_cards where account_id = p_account) then
    raise exception 'gelir kredi kartına yatamaz; bir vadesiz ya da nakit hesap seç';
  end if;
  if p_category is not null and not exists (select 1 from categories where id = p_category and budget_id = p_budget) then
    raise exception 'kategori bu bütçeye ait değil';
  end if;
end $$;

create function add_planned(
  p_budget uuid, p_kind category_kind, p_name text, p_amount numeric, p_due date,
  p_certainty planned_certainty default 'expected', p_account uuid default null,
  p_category uuid default null, p_note text default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'ad gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  if p_due is null then raise exception 'tarih gerekli'; end if;
  perform check_planned_refs(p_budget, p_kind, p_account, p_category);
  insert into planned_items (budget_id, kind, name, amount, due_date, certainty, account_id, category_id, note)
  values (p_budget, p_kind, trim(p_name), p_amount, p_due, coalesce(p_certainty, 'expected'), p_account, p_category,
          nullif(trim(p_note), ''))
  returning id into v_id;
  return v_id;
end $$;

create function update_planned(
  p_item uuid, p_name text, p_amount numeric, p_due date,
  p_certainty planned_certainty default 'expected', p_account uuid default null,
  p_category uuid default null, p_note text default null
) returns void
language plpgsql as $$
declare it planned_items;
begin
  select * into it from planned_items where id = p_item;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(it.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if it.transaction_id is not null then raise exception 'gerçekleşmiş kalem değiştirilemez; önce geri al'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'ad gerekli'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  if p_due is null then raise exception 'tarih gerekli'; end if;
  perform check_planned_refs(it.budget_id, it.kind, p_account, p_category);
  update planned_items
     set name = trim(p_name), amount = p_amount, due_date = p_due, certainty = coalesce(p_certainty, 'expected'),
         account_id = p_account, category_id = p_category, note = nullif(trim(p_note), '')
   where id = p_item;
end $$;

-- Gerçekleşti: gerçek tutar ve tarihle bir işlem oluşturur (harcama ya da gelir)
create function complete_planned(p_item uuid, p_amount numeric default null, p_on date default current_date,
                                 p_account uuid default null) returns uuid
language plpgsql as $$
declare it planned_items; v_txn uuid; v_account uuid;
begin
  select * into it from planned_items where id = p_item for update;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(it.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if it.transaction_id is not null then raise exception 'bu kalem zaten gerçekleşti olarak işaretli'; end if;
  v_account := coalesce(p_account, it.account_id);
  perform check_planned_refs(it.budget_id, it.kind, v_account, it.category_id);
  v_txn := add_transaction(it.budget_id, it.kind::text::txn_kind, coalesce(p_amount, it.amount),
                           coalesce(p_on, current_date), v_account, it.category_id, it.name);
  update planned_items set transaction_id = v_txn where id = p_item;
  return v_txn;
end $$;

-- Geri al: oluşturulan işlemi siler, kalem yeniden planlı olur
create function reopen_planned(p_item uuid) returns void
language plpgsql as $$
declare it planned_items;
begin
  select * into it from planned_items where id = p_item for update;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(it.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if it.transaction_id is not null then
    delete from transactions where id = it.transaction_id;
  end if;
end $$;

-- Liste: planlılar ve son 60 günde gerçekleşenler
create function planned_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, kind category_kind, name text, amount numeric, due_date date, certainty planned_certainty,
               account_id uuid, account_name text, category_id uuid, category_name text, note text,
               transaction_id uuid, done_amount numeric, done_on date)
language sql stable as $$
  select p.id, p.kind, p.name, p.amount, p.due_date, p.certainty, p.account_id, a.name, p.category_id, c.name, p.note,
         p.transaction_id, t.amount_base, t.occurred_on
    from planned_items p
    left join accounts a on a.id = p.account_id
    left join categories c on c.id = p.category_id
    left join transactions t on t.id = p.transaction_id
   where p.budget_id = p_budget
     and (p.transaction_id is null or t.occurred_on >= p_today - 60)
   order by p.transaction_id is not null, p.due_date, p.name;
$$;

-- Kalemin bütçede sayıldığı gün: karttan ödenecekse kartın son ödeme günü
create function planned_effective_date(p planned_items) returns date
language sql stable as $$
  select coalesce(
    (select s.due_date from transactions t join card_statements s on s.id = t.statement_id where t.id = p.transaction_id),
    (select t.occurred_on from transactions t where t.id = p.transaction_id and p.transaction_id is not null
        and not exists (select 1 from credit_cards cc where cc.account_id = t.account_id)),
    case when exists (select 1 from credit_cards cc where cc.account_id = p.account_id)
         then (card_cycle_for_date(p.account_id, p.due_date)).due_date end,
    p.due_date)
$$;

-- ---------------------------------------------------------------------------
-- Projeksiyon: planlı kalemler (beklenenler net'e dahil; "belki"ler ayrı)
-- ---------------------------------------------------------------------------
drop function if exists budget_projection(uuid, int, date);
create function budget_projection(p_budget uuid, p_periods int default 6, p_today date default current_date)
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
                where t.category_id = c.id and t.deleted_at is null and t.occurrence_id is null
                  and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                  and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)), 0)
             else 0 end)), 0)
      into estimated_spending
      from categories c
     where c.budget_id = p_budget and c.kind = 'expense'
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

-- ---------------------------------------------------------------------------
-- Nakit akışı ve yaklaşanlar: beklenen planlı kalemler
-- ---------------------------------------------------------------------------
create or replace function cash_flow(p_budget uuid, p_from date default current_date, p_days int default 45)
returns table (day date, kind text, title text, amount numeric, balance numeric)
language sql stable as $$
  with start as (
    select coalesce(sum(account_balance(a.id, p_from - 1)), 0) as bal
      from accounts a
     where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
  ),
  ev as (
    select o.due_date as day, i.kind::text as kind, i.name as title,
           case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount) as amount
      from recurring_occurrences o
      join recurring_items i on i.id = o.item_id and i.deleted_at is null
     where o.budget_id = p_budget and o.status in ('planned', 'paid') and o.statement_id is null
       and o.due_date between p_from and p_from + p_days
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
           case d.direction when 'borrowed' then -v.remaining else v.remaining end
      from personal_debts d join v_debt_balances v on v.debt_id = d.id
     where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days
    union all
    select d.issued_on, 'debt_issue',
           case d.direction when 'borrowed' then d.person || ' · alınan borç' else d.person || ' · verilen borç' end,
           case d.direction when 'borrowed' then d.amount else -d.amount end
      from personal_debts d
     where d.budget_id = p_budget and d.account_id is not null and d.issued_on between p_from and p_from + p_days
    union all
    select p.paid_on, 'debt_payment',
           case d.direction when 'lent' then d.person || ' · tahsilat' else d.person || ' · geri ödeme' end,
           case d.direction when 'lent' then p.amount else -p.amount end
      from debt_payments p join personal_debts d on d.id = p.debt_id
     where p.budget_id = p_budget and p.account_id is not null and p.paid_on between p_from and p_from + p_days
    union all
    -- beklenen planlı gider / gelir (kartla ödenecekler ekstreyle düşer, burada sayılmaz)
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
         case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end,
         null, v.remaining, null, false
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days
  union all
  -- beklenen tek seferlik giderler
  select p.due_date, 'planned', p.name, acc.name, p.amount, null, false
    from planned_items p
    left join accounts acc on acc.id = p.account_id
   where p.budget_id = p_budget and p.kind = 'expense' and p.transaction_id is null and p.certainty = 'expected'
     and p.due_date between p_from and p_from + p_days
   order by 1, 2
$$;

notify pgrst, 'reload schema';
