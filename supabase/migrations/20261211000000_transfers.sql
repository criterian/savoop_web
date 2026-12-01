-- Tek akışta transfer ve ödeme: bir nakit / vadesiz / vadeli hesaptan
-- başka bir hesaba, kredi kartına (ekstre borcuna), kredi taksitine ya da kişisel borca.

-- Taksit / ödeme başka bir hesaptan yapıldıysa (kalemin kendi hesabı yerine)
alter table recurring_occurrences
  add column paid_from_account uuid references accounts (id) on delete set null,
  add column paid_on date;   -- transferle ödendiyse ödeme günü (bakiye ve nakit akışı bu günü kullanır)

-- "Ödendi" geri alınınca ödeme hesabı da temizlenir
create function clear_paid_from_account() returns trigger language plpgsql as $$
begin
  if new.status <> 'paid' then new.paid_from_account := null; new.paid_on := null; end if;
  return new;
end $$;
create trigger recurring_occurrences_paid_from before update of status on recurring_occurrences
  for each row execute function clear_paid_from_account();

-- Bakiye: ödenmiş tekrarın ödeme hesabı varsa o hesaptan düşer
create or replace function account_balance(p_account uuid, p_as_of date default current_date) returns numeric
language sql stable as $$
  with a as (select * from accounts where id = p_account),
       d as (select find_default_cash_account(a.budget_id) as id from a)
  select a.opening_balance
       + coalesce((select sum(case t.kind when 'income' then t.amount_base when 'refund' then t.amount_base
                                          when 'expense' then -t.amount_base when 'card_payment' then -t.amount_base
                                          when 'transfer' then -t.amount_base else 0 end)
                     from transactions t
                    where t.account_id = a.id and t.deleted_at is null and t.occurred_on <= p_as_of), 0)
       + coalesce((select sum(t.amount_base) from transactions t
                    where t.counter_account_id = a.id and t.kind = 'transfer' and t.deleted_at is null
                      and t.occurred_on <= p_as_of), 0)
       + coalesce((select sum(case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount))
                     from recurring_occurrences o
                     join recurring_items i on i.id = o.item_id and i.deleted_at is null
                    where o.status = 'paid' and o.statement_id is null and coalesce(o.paid_on, o.due_date) <= p_as_of
                      and coalesce(o.paid_from_account, i.account_id, (select id from d)) = a.id), 0)
       -- borç verdim: hesaptan çıktı (−) · borç aldım: hesaba girdi (+)
       + coalesce((select sum(case pd.direction when 'borrowed' then pd.amount else -pd.amount end)
                     from personal_debts pd where pd.account_id = a.id and pd.issued_on <= p_as_of), 0)
       -- geri ödeme: alacak tahsil edildi (+) · borç ödendi (−)
       + coalesce((select sum(case pd.direction when 'lent' then dp.amount else -dp.amount end)
                     from debt_payments dp join personal_debts pd on pd.id = dp.debt_id
                    where dp.account_id = a.id and dp.paid_on <= p_as_of), 0)
    from a
$$;

-- Kaynak hesap: bütçenin nakit, vadesiz ya da vadeli hesabı
create function check_source_account(p_budget uuid, p_account uuid) returns void
language plpgsql stable as $$
begin
  if p_account is null or not exists (
       select 1 from accounts where id = p_account and budget_id = p_budget and kind in ('bank', 'cash', 'savings')
          and deleted_at is null) then
    raise exception 'paranın çıktığı hesap nakit, vadesiz ya da vadeli bir hesap olmalı';
  end if;
end $$;

-- Kredi kartına ödeme: tutar ödenmemiş ekstrelere son ödeme tarihi en yakın olandan başlayarak dağıtılır
-- (kesilmemiş dönemin harcamaları da öne ödenebilir). Kart borcundan fazlası reddedilir.
create function pay_card(p_card uuid, p_amount numeric, p_paid_on date default current_date, p_from_account uuid default null)
returns int
language plpgsql as $$
declare v_budget uuid; v_left numeric; v_total numeric; r record; n int := 0; v_part numeric;
begin
  select budget_id into v_budget from accounts where id = p_card and kind = 'credit_card';
  if v_budget is null then raise exception 'kart bulunamadı'; end if;
  if not can_edit_budget(v_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  perform check_source_account(v_budget, coalesce(p_from_account, default_cash_account(v_budget)));
  v_left := round(p_amount, 2);
  if v_left is null or v_left <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  select coalesce(sum(t.remaining), 0) into v_total
    from v_statement_totals t join card_statements s on s.id = t.statement_id
   where s.card_account_id = p_card and s.status <> 'paid' and t.remaining > 0;
  if v_left > v_total + 0.005 then
    raise exception 'tutar kart borcundan fazla olamaz (borç: %)', tr_money(v_total);
  end if;

  for r in
    select s.id, t.remaining from card_statements s join v_statement_totals t on t.statement_id = s.id
     where s.card_account_id = p_card and s.status <> 'paid' and t.remaining > 0
     order by s.due_date, s.statement_date
  loop
    exit when v_left <= 0;
    v_part := least(v_left, r.remaining);
    perform pay_statement(r.id, v_part, p_paid_on, p_from_account);
    v_left := v_left - v_part;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Kredi taksiti öde: sıradaki ödenmemiş taksit ödendi olarak işaretlenir, seçilen hesaptan düşer
create function pay_loan_installment(p_loan uuid, p_from_account uuid default null, p_paid_on date default current_date,
                                     p_amount numeric default null) returns date
language plpgsql as $$
declare l loans; o recurring_occurrences; v_from uuid;
begin
  select * into l from loans where id = p_loan;
  if not found then raise exception 'kredi bulunamadı'; end if;
  if not can_edit_budget(l.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if l.closed_on is not null then raise exception 'bu kredi kapatılmış'; end if;
  v_from := coalesce(p_from_account, (select account_id from recurring_items where id = l.recurring_item_id),
                     default_cash_account(l.budget_id));
  perform check_source_account(l.budget_id, v_from);
  select * into o from recurring_occurrences
   where item_id = l.recurring_item_id and status = 'planned'
   order by due_date limit 1;
  if not found then raise exception 'ödenecek taksit kalmadı'; end if;
  if p_amount is not null and p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  update recurring_occurrences
     set status = 'paid', actual_amount = round(coalesce(p_amount, actual_amount, expected_amount), 2),
         paid_from_account = v_from, paid_on = p_paid_on
   where id = o.id;
  return o.due_date;
end $$;

-- Transfer ekranı: paranın gidebileceği yerler ve önerilen tutar
create function transfer_targets(p_budget uuid, p_today date default current_date)
returns table (kind text, id uuid, name text, detail text, amount numeric, due_date date)
language sql stable as $$
  -- hesaplar (bakiye)
  select 'account', a.id, a.name,
         case a.kind when 'cash' then 'Nakit' when 'bank' then 'Vadesiz' else 'Vadeli' end, account_balance(a.id, p_today), null::date
    from accounts a
   where a.budget_id = p_budget and a.kind in ('bank', 'cash', 'savings') and a.deleted_at is null and not a.is_archived
  union all
  -- kartlar: önerilen tutar en yakın son ödemeli ekstrenin kalanı; ayrıntıda toplam borç
  select 'card', a.id, a.name,
         'Toplam borç ' || tr_money(coalesce(sum(t.remaining), 0)),
         (select t2.remaining from card_statements s2 join v_statement_totals t2 on t2.statement_id = s2.id
           where s2.card_account_id = a.id and s2.status <> 'paid' and t2.remaining > 0 and s2.statement_date <= p_today
           order by s2.due_date limit 1),
         (select s2.due_date from card_statements s2 join v_statement_totals t2 on t2.statement_id = s2.id
           where s2.card_account_id = a.id and s2.status <> 'paid' and t2.remaining > 0
           order by s2.due_date limit 1)
    from accounts a
    left join card_statements s on s.card_account_id = a.id and s.status <> 'paid'
    left join v_statement_totals t on t.statement_id = s.id and t.remaining > 0
   where a.budget_id = p_budget and a.kind = 'credit_card' and a.deleted_at is null and not a.is_archived
   group by a.id, a.name, a.sort_order
  union all
  -- krediler: sıradaki taksit
  select 'loan', l.id, l.name, 'Sıradaki taksit', coalesce(o.actual_amount, o.expected_amount), o.due_date
    from loans l
    cross join lateral (select * from recurring_occurrences x
                         where x.item_id = l.recurring_item_id and x.status = 'planned'
                         order by x.due_date limit 1) o
   where l.budget_id = p_budget and l.closed_on is null
  union all
  -- kişilere borçlar (kalan)
  select 'debt', d.id, d.person, 'Kalan borç', v.remaining, d.due_date
    from personal_debts d join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and d.direction = 'borrowed' and v.remaining > 0
  order by 1, 6 nulls last, 3
$$;

-- Nakit akışı: transferle ödenen tekrar ödeme gününde sayılır
create or replace function cash_flow(p_budget uuid, p_from date default current_date, p_days int default 45)
returns table (day date, kind text, title text, amount numeric, balance numeric)
language sql stable as $$
  with start as (
    select coalesce(sum(account_balance(a.id, p_from - 1)), 0) as bal
      from accounts a
     where a.budget_id = p_budget and a.kind in ('bank', 'cash') and a.deleted_at is null and not a.is_archived
  ),
  ev as (
    select coalesce(o.paid_on, o.due_date) as day, i.kind::text as kind, i.name as title,
           case i.kind when 'income' then 1 else -1 end * coalesce(o.actual_amount, o.expected_amount) as amount
      from recurring_occurrences o
      join recurring_items i on i.id = o.item_id and i.deleted_at is null
     where o.budget_id = p_budget and o.status in ('planned', 'paid') and o.statement_id is null
       and coalesce(o.paid_on, o.due_date) between p_from and p_from + p_days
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

notify pgrst, 'reload schema';
