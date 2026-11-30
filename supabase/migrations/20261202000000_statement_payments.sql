-- Ekstre ödemesi: tamamı, asgari ya da başka bir tutar. Ödeme, banka/nakit hesabından
-- karta yapılan bir `card_payment` işlemidir ve ödediği ekstreye bağlanır (statement_id).

-- Ekstre toplamı yalnızca harcama ve iadelerden oluşur (ödemeler toplama girmez);
-- sona ödenen ve kalan tutar eklendi.
create or replace view v_statement_totals with (security_invoker = true) as
select s.id as statement_id, s.budget_id, s.card_account_id, s.statement_date, s.due_date,
       coalesce(tx.total, 0)  as purchases,
       coalesce(ins.total, 0) as installments,
       coalesce(oc.total, 0)  as recurring,
       coalesce(s.imported_total, coalesce(tx.total, 0) + coalesce(ins.total, 0) + coalesce(oc.total, 0)) as total,
       round(coalesce(s.imported_total, coalesce(tx.total, 0) + coalesce(ins.total, 0) + coalesce(oc.total, 0))
             * effective_min_payment_rate(s.card_account_id), 2) as min_payment_estimate,
       coalesce(pay.total, 0) as paid,
       greatest(coalesce(s.imported_total, coalesce(tx.total, 0) + coalesce(ins.total, 0) + coalesce(oc.total, 0))
                - coalesce(pay.total, 0), 0) as remaining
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
                      where t.statement_id = s.id and t.deleted_at is null and t.kind = 'card_payment') pay on true;

-- Ekstreyi öde. p_amount boşsa kalan tutarın tamamı. Kaynak hesap boşsa "Banka / nakit".
create or replace function pay_statement(
  p_statement uuid, p_amount numeric default null, p_paid_on date default current_date, p_from_account uuid default null
) returns uuid
language plpgsql as $$
declare s card_statements; t v_statement_totals; v_amount numeric; v_from uuid; v_id uuid;
begin
  select * into s from card_statements where id = p_statement;
  if not found then raise exception 'ekstre bulunamadı'; end if;
  if not can_edit_budget(s.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  select * into t from v_statement_totals where statement_id = p_statement;

  v_amount := round(coalesce(p_amount, t.remaining), 2);
  if v_amount is null or v_amount <= 0 then raise exception 'ödenecek tutar yok'; end if;
  v_from := coalesce(p_from_account, default_cash_account(s.budget_id));
  if not exists (select 1 from accounts where id = v_from and budget_id = s.budget_id and kind <> 'credit_card') then
    raise exception 'ödeme hesabı bu bütçeye ait değil';
  end if;

  insert into transactions (budget_id, account_id, counter_account_id, kind, occurred_on, amount, currency,
                            amount_base, description, statement_id, created_by)
  select s.budget_id, v_from, s.card_account_id, 'card_payment', p_paid_on, v_amount, a.currency, v_amount,
         'Ekstre ödemesi', s.id, auth.uid()
    from accounts a where a.id = v_from
  returning id into v_id;

  select * into t from v_statement_totals where statement_id = p_statement;
  update card_statements
     set status = case when t.remaining <= 0.005 then 'paid' else 'partially_paid' end::statement_status
   where id = p_statement;
  return v_id;
end $$;

-- Ödeme işaretini geri al (yanlış girişte): ekstreye bağlı ödemeler silinir.
create or replace function undo_statement_payments(p_statement uuid) returns void
language plpgsql as $$
declare s card_statements;
begin
  select * into s from card_statements where id = p_statement;
  if not found then raise exception 'ekstre bulunamadı'; end if;
  if not can_edit_budget(s.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  delete from transactions where statement_id = p_statement and kind = 'card_payment';
  update card_statements set status = 'open' where id = p_statement;
end $$;

-- Ekran için ekstreler: yakın dönemdekiler ve geçmişte ödenmemiş kalanlar.
-- phase: open (kesim olmadı) · due (kesildi, ödenecek) · overdue (son ödeme geçti) · paid
create or replace function statement_overview(p_budget uuid, p_today date default current_date)
returns table (id uuid, card_account_id uuid, card_name text, statement_date date, due_date date,
               original_due_date date, total numeric, min_payment numeric, paid numeric, remaining numeric,
               phase text)
language sql stable as $$
  select s.id, s.card_account_id, a.name, s.statement_date, s.due_date, s.original_due_date,
         t.total, t.min_payment_estimate, t.paid, t.remaining,
         case when s.status = 'paid' or (t.remaining <= 0.005 and t.paid > 0) then 'paid'
              when s.statement_date > p_today then 'open'
              when s.due_date < p_today then 'overdue'
              else 'due' end
    from card_statements s
    join accounts a on a.id = s.card_account_id
    join v_statement_totals t on t.statement_id = s.id
   where s.budget_id = p_budget
     and s.statement_date <= p_today + 45
     and (t.total > 0 or t.paid > 0)
     and (s.due_date >= p_today - 45 or (s.status <> 'paid' and t.remaining > 0))
   order by s.due_date, a.name;
$$;

-- Yaklaşan ödemelerde kısmen ödenmiş ekstrenin kalanı gösterilir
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
   order by 1, 2
$$;
