-- Kredi ödeme planı, ikinci adım: ödemesiz dönem ve son taksitte balon ödeme.
-- Taksitler yine uygulamada hesaplanıp loan_schedule'a yazılır; buradaki alanlar planı yeniden düzenleyebilmek içindir.

alter table loans
  add column grace_months smallint check (grace_months between 1 and 60),
  add column grace_kind text check (grace_kind in ('interest_only', 'capitalized')),
  add column balloon numeric(14,2) check (balloon > 0);

-- Ayrı fonksiyon: eski istemcilerin çağırdığı set_loan_schedule imzası değişmez
create or replace function set_loan_plan_extras(p_loan uuid, p_grace_months int, p_grace_kind text, p_balloon numeric)
returns void
language plpgsql as $$
declare l loans;
begin
  select * into l from loans where id = p_loan;
  if not found then raise exception 'kredi bulunamadı'; end if;
  if not can_edit_budget(l.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_grace_months is not null and (p_grace_months < 1 or p_grace_months > 60 or p_grace_months >= l.term_count and p_grace_kind = 'interest_only') then
    raise exception 'geçersiz ödemesiz dönem';
  end if;
  if p_grace_months is not null and p_grace_kind not in ('interest_only', 'capitalized') then raise exception 'geçersiz ödemesiz dönem'; end if;
  if p_balloon is not null and (p_balloon <= 0 or p_balloon >= l.principal) then raise exception 'geçersiz balon ödeme'; end if;
  update loans
     set grace_months = p_grace_months,
         grace_kind = case when p_grace_months is not null then p_grace_kind end,
         balloon = p_balloon
   where id = p_loan;
end $$;

revoke execute on function set_loan_plan_extras(uuid, int, text, numeric) from public, anon;
grant execute on function set_loan_plan_extras(uuid, int, text, numeric) to authenticated;

create or replace function set_loan_schedule(p_loan uuid, p_plan text, p_step_rate numeric, p_step_every int, p_rows jsonb)
returns void
language plpgsql as $$
declare l loans; v_n int;
begin
  select * into l from loans where id = p_loan;
  if not found then raise exception 'kredi bulunamadı'; end if;
  if not can_edit_budget(l.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_plan not in ('annuity', 'equal_principal', 'step', 'custom') then raise exception 'geçersiz ödeme planı'; end if;

  delete from loan_schedule where loan_id = p_loan;

  if p_rows is not null and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0 then
    v_n := jsonb_array_length(p_rows);
    if v_n <> l.term_count then raise exception 'ödeme planı vade kadar taksit içermeli'; end if;
    insert into loan_schedule (loan_id, seq, amount, principal_part, interest_part)
    select p_loan, (r ->> 'seq')::int, round((r ->> 'amount')::numeric, 2),
           round(coalesce((r ->> 'principal')::numeric, 0), 2), round(coalesce((r ->> 'interest')::numeric, 0), 2)
      from jsonb_array_elements(p_rows) r;
    if (select count(distinct seq) from loan_schedule where loan_id = p_loan and seq between 1 and v_n) <> v_n then
      raise exception 'ödeme planı vade kadar taksit içermeli';
    end if;
    if exists (select 1 from loan_schedule where loan_id = p_loan and amount < 0) then
      raise exception 'tutar sıfır ya da daha büyük olmalı';
    end if;
  elsif p_plan <> 'annuity' then
    raise exception 'ödeme planı vade kadar taksit içermeli';
  end if;

  update loans
     set plan_type = p_plan,
         step_rate = case when p_plan = 'step' then p_step_rate end,
         step_every = case when p_plan = 'step' then p_step_every end,
         -- eşit taksitliye dönülünce ödemesiz dönem ve balon da kalkar
         grace_months = case when p_plan = 'annuity' then null else grace_months end,
         grace_kind = case when p_plan = 'annuity' then null else grace_kind end,
         balloon = case when p_plan = 'annuity' then null else balloon end
   where id = p_loan;

  -- planlı tekrarların tahminleri plana göre tazelenir (gerçek tutarı girilmişlere dokunulmaz)
  perform refresh_item_estimates(l.recurring_item_id);
end $$;


drop function loan_overview(uuid, date);
create function loan_overview(p_budget uuid, p_today date default current_date)
returns table(id uuid, name text, lender text, kind loan_kind, principal numeric, monthly_rate numeric, term_count smallint,
              payment numeric, first_due date, paid_count integer, next_due date, account_id uuid, account_name text,
              closed_on date, currency character, fx_rate numeric, plan_type text, step_rate numeric, step_every smallint,
              grace_months smallint, grace_kind text, balloon numeric)
language sql stable as $$
  select l.id, l.name, l.lender, l.kind, l.principal, l.monthly_rate, l.term_count, l.payment, l.first_due,
         l.paid_before + (select count(*)::int from recurring_occurrences o
                           where o.item_id = l.recurring_item_id and (o.status = 'paid' or o.due_date < p_today)),
         (select min(o.due_date) from recurring_occurrences o
           where o.item_id = l.recurring_item_id and o.status = 'planned' and o.due_date >= p_today),
         i.account_id, a.name, l.closed_on, l.currency, fx_rate(l.currency, budget_base(p_budget)),
         l.plan_type, l.step_rate, l.step_every, l.grace_months, l.grace_kind, l.balloon
    from loans l
    join recurring_items i on i.id = l.recurring_item_id
    left join accounts a on a.id = i.account_id
   where l.budget_id = p_budget
   order by l.closed_on nulls first, l.first_due
$$;


notify pgrst, 'reload schema';
