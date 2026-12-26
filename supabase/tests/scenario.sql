\set ON_ERROR_STOP on
\pset footer off

-- ---- tarih kuralları ----
select 'nbd 12 Ara Cmt -> 14 Pzt' t, next_business_day('2026-12-12') = '2026-12-14' ok
union all select 'nbd 1 Oca tatil -> 4 Oca', next_business_day('2027-01-01') = '2027-01-04'
union all select 'nbd arife 8 Mar kaymaz', next_business_day('2027-03-08') = '2027-03-08'
union all select 'nbd 9 Mar bayram -> 12 Mar', next_business_day('2027-03-09') = '2027-03-12'
union all select 'nbd 15 May Cmt arife+bayram -> 20 May', next_business_day('2027-05-15') = '2027-05-20'
union all select 'period 30 Kas (15)', (budget_period(15, '2026-11-30')).period_start = '2026-11-15' and (budget_period(15, '2026-11-30')).period_end = '2026-12-14'
union all select 'period 10 Kas (15)', (budget_period(15, '2026-11-10')).period_start = '2026-10-15'
union all select 'period 31 Şub clamp', (budget_period(31, '2027-02-10')).period_start = '2027-01-31' and (budget_period(31, '2027-02-10')).period_end = '2027-02-27';

-- ---- senaryo verisi ----
insert into auth.users values ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
insert into budgets (id, name, period_start_day, created_by)
values ('10000000-0000-0000-0000-000000000001', 'Ev', 15, '00000000-0000-0000-0000-000000000001');

insert into accounts (id, budget_id, kind, name) values
 ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'bank', 'Vadesiz'),
 ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'credit_card', 'Maaş Kartı'),
 ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'credit_card', 'Seyahat Kartı'),
 ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'credit_card', 'Market Kartı');
insert into credit_cards (account_id, budget_id, due_day, statement_day, credit_limit) values
 ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 12, null, 80000),
 ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 1, 22, 120000),
 ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 25, null, 40000);

select 'cycle maaş 28 Kas' t, c.statement_date = '2026-12-02' and c.due_date = '2026-12-14' and c.original_due_date = '2026-12-12' ok
  from card_cycle_for_date('20000000-0000-0000-0000-000000000002', '2026-11-28') c
union all select 'cycle maaş 2 Ara (kesim günü dahil)', c.statement_date = '2026-12-02'
  from card_cycle_for_date('20000000-0000-0000-0000-000000000002', '2026-12-02') c
union all select 'cycle maaş 3 Ara -> Oca', c.statement_date = '2027-01-02' and c.due_date = '2027-01-12'
  from card_cycle_for_date('20000000-0000-0000-0000-000000000002', '2026-12-03') c
union all select 'cycle maaş +2 erteleme', c.statement_date = '2027-02-02' and c.due_date = '2027-02-12'
  from card_cycle_for_date('20000000-0000-0000-0000-000000000002', '2026-11-28', 2) c
union all select 'cycle seyahat manuel kesim 22, 1 Oca tatil', c.statement_date = '2026-12-22' and c.due_date = '2027-01-04' and c.period_start = '2026-11-23'
  from card_cycle_for_date('20000000-0000-0000-0000-000000000003', '2026-12-10') c
union all select 'cycle market', c.statement_date = '2026-12-15' and c.due_date = '2026-12-25'
  from card_cycle_for_date('20000000-0000-0000-0000-000000000004', '2026-12-01') c;

-- taksit: toplam 22.050 / 9
insert into installment_plans (id, budget_id, card_account_id, description, purchase_date, total_amount, installment_count, entry_mode)
values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002',
        'Buzdolabı', '2026-11-28', 22050, 9, 'total');
select generate_installments('30000000-0000-0000-0000-000000000001');
select seq, amount, due_date, to_char(due_date, 'Dy') gun from installments
 where plan_id = '30000000-0000-0000-0000-000000000001' order by seq;

-- taksit: kuruş farkı (1000 / 3) + 2 döngü erteleme
insert into installment_plans (id, budget_id, card_account_id, description, purchase_date, total_amount, installment_count, entry_mode, defer_cycles)
values ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002',
        'Kulaklık', '2026-11-28', 1000, 3, 'total', 2);
select generate_installments('30000000-0000-0000-0000-000000000002');
select seq, amount, due_date from installments where plan_id = '30000000-0000-0000-0000-000000000002' order by seq;

-- aylık tutar modu
insert into installment_plans (id, budget_id, card_account_id, description, purchase_date, monthly_amount, installment_count, entry_mode)
values ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003',
        'Uçak bileti', '2026-11-20', 1900, 3, 'monthly');
select generate_installments('30000000-0000-0000-0000-000000000003');
select 'monthly total' t, total_amount = 5700 ok from installment_plans where id = '30000000-0000-0000-0000-000000000003';

-- kategori ve geçmiş harcamalar (3 dönem market: 5000, 5500, 6000 -> ort 5500)
insert into categories (id, budget_id, name) values
 ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Market');
insert into transactions (budget_id, account_id, category_id, kind, occurred_on, amount, currency, amount_base) values
 ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000001', 'expense', '2026-08-20', 5000, 'TRY', 5000),
 ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000001', 'expense', '2026-09-20', 5500, 'TRY', 5500),
 ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000001', 'expense', '2026-10-20', 6000, 'TRY', 6000),
 ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000001', 'expense', '2026-11-20', 3120, 'TRY', 3120);
select 'kart harcaması ekstreye bağlandı' t, count(*) = 4 ok from transactions where statement_id is not null;
select 'market tahmini 5500' t, category_estimate('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '2026-11-15') = 5500 ok;
select 'tek dönem verisi varsa o dönem' t, category_estimate('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '2026-09-15', '2026-09-20') = 5000 ok;

-- tekrarlayan: maaş, kira, 12 aylık telefon (karttan), değişken elektrik
insert into recurring_items (id, budget_id, kind, name, account_id, amount, estimate_method, day_of_month, start_date, months_count) values
 ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'income', 'Maaş', '20000000-0000-0000-0000-000000000001', 62000, 'fixed', 15, '2026-01-15', null),
 ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'fixed_expense', 'Kira', '20000000-0000-0000-0000-000000000001', 22000, 'fixed', 1, '2026-01-01', null),
 ('50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'fixed_expense', 'Telefon', '20000000-0000-0000-0000-000000000002', 1000, 'fixed', 20, '2026-06-15', 12),
 ('50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'variable_expense', 'Elektrik', '20000000-0000-0000-0000-000000000001', 1200, 'avg3', 8, '2026-09-01', null);
select generate_occurrences(id, '2027-06-30') from recurring_items;
update recurring_occurrences set actual_amount = v.a, status = 'paid'
  from (values ('2026-09-08'::date, 1150), ('2026-10-08', 1260), ('2026-11-08', 1520)) v(d, a)
 where item_id = '50000000-0000-0000-0000-000000000004' and due_date = v.d;
select generate_occurrences('50000000-0000-0000-0000-000000000004', '2027-06-30');
select 'elektrik tahmini 1310' t, expected_amount = 1310 ok from recurring_occurrences
 where item_id = '50000000-0000-0000-0000-000000000004' and due_date = '2026-12-08';
select 'telefon 12 ay' t, count(*) = 12 ok from recurring_occurrences where item_id = '50000000-0000-0000-0000-000000000003';
select 'telefon karttan -> ekstreye bağlı' t, bool_and(statement_id is not null) ok from recurring_occurrences where item_id = '50000000-0000-0000-0000-000000000003';

select * from v_statement_totals order by statement_date limit 4;
select * from budget_projection('10000000-0000-0000-0000-000000000001', 6, '2026-11-30');
select 'kart harcamaları ödeme yükü tahminine girmez (ekstrede sayılır), Bütçe ekranı tahmini değişmez' t,
       (select bool_and(estimated_spending = 0) from budget_projection('10000000-0000-0000-0000-000000000001', 6, '2026-11-30') where period_start > '2026-11-15')
   and category_estimate('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '2026-12-15', '2026-11-30') = 5500 ok;
insert into transactions (id, budget_id, account_id, category_id, kind, occurred_on, amount, currency, amount_base) values
 ('60000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 'expense', '2026-10-21', 900, 'TRY', 900);
select 'nakit / banka harcaması tahmine 3 dönem ortalamasıyla girer' t,
       (select bool_and(estimated_spending = 300) from budget_projection('10000000-0000-0000-0000-000000000001', 6, '2026-11-30') where period_start > '2026-11-15') ok;
delete from transactions where id = '60000000-0000-0000-0000-0000000000e1';

-- iptal
select cancel_installment_plan('30000000-0000-0000-0000-000000000002', '2026-12-10');
select 'iptal: ertelemeli taksitler iptal' t, count(*) filter (where status = 'cancelled') = 3 ok
  from installments where plan_id = '30000000-0000-0000-0000-000000000002';

-- asgari ödeme: ülke varsayılanı %40 -> bütçe ayarı -> kart
select 'asgari: TR varsayılanı %40' t, effective_min_payment_rate('20000000-0000-0000-0000-000000000002') = 0.40 ok
union all select 'asgari: ekstre tahmini %40', bool_and(min_payment_estimate = round(total * 0.40, 2)) from v_statement_totals;
update budgets set min_payment_rate = 0.25 where id = '10000000-0000-0000-0000-000000000001';
select 'asgari: Ayarlar bütçe oranı %25' t, effective_min_payment_rate('20000000-0000-0000-0000-000000000002') = 0.25 ok;
update credit_cards set min_payment_rate = 0.30 where account_id = '20000000-0000-0000-0000-000000000003';
select 'asgari: kart bazında %30' t, effective_min_payment_rate('20000000-0000-0000-0000-000000000003') = 0.30
   and effective_min_payment_rate('20000000-0000-0000-0000-000000000002') = 0.25 ok;
update budgets set min_payment_rate = null where id = '10000000-0000-0000-0000-000000000001';
update credit_cards set min_payment_rate = null where account_id = '20000000-0000-0000-0000-000000000003';

-- yaklaşan ödemeler (30 Kas'tan 30 gün)
select 'yaklaşan: maaş kartı 12->14 Ara kaydı' t, exists (select 1 from upcoming_payments('10000000-0000-0000-0000-000000000001', '2026-11-30')
   where kind = 'card_due' and title = 'Maaş Kartı' and due_date = '2026-12-14' and original_due_date = '2026-12-12') ok
union all select 'yaklaşan: kira 1 Ara, elektrik tahmini', (select count(*) from upcoming_payments('10000000-0000-0000-0000-000000000001', '2026-11-30')
   where (title = 'Kira' and amount = 22000) or (title = 'Elektrik' and is_estimate)) = 2
union all select 'yaklaşan: gelir ve karttaki fatura ayrı satır değil', not exists (select 1 from upcoming_payments('10000000-0000-0000-0000-000000000001', '2026-11-30')
   where title in ('Maaş', 'Telefon'));

-- ---- RLS ----
create function raises(p_sql text) returns boolean language plpgsql as $$
begin execute p_sql; return false; exception when others then return true; end $$;
create function error_of(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
grant select, insert, update, delete on all tables in schema public to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select 'RLS: yabancı kullanıcı göremez' t, count(*) = 0 ok from transactions;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select 'RLS: sahip görür' t, count(*) = 4 ok from transactions;
select create_budget('Yeni', 15);
select 'create_budget: owner + 10 kategori' t, (select count(*) from categories c where c.budget_id = b.id) = 10
   and exists (select 1 from budget_members m where m.budget_id = b.id and m.role = 'owner'
               and m.user_id = '00000000-0000-0000-0000-000000000001') ok
  from budgets b where b.name = 'Yeni';

-- kart, gelir ve fatura girişi (oturumdaki kullanıcı olarak)
select add_card(b.id, 'Bonus', 12, null, 50000, '4321') from budgets b where b.name = 'Yeni';
select 'add_card: hesap + kart + açık ekstre' t,
       (select count(*) from accounts a join credit_cards cc on cc.account_id = a.id where a.budget_id = b.id and a.name = 'Bonus' and cc.last4 = '4321') = 1
   and (select count(*) from card_statements s where s.budget_id = b.id and s.statement_date >= current_date) = 1 ok
  from budgets b where b.name = 'Yeni';
select add_recurring(b.id, 'income', 'Maaş', 60000, 15) from budgets b where b.name = 'Yeni';
select add_recurring(b.id, 'fixed_expense', 'Telefon', 900, 20, current_date, 12, a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Bonus' where b.name = 'Yeni';
select add_recurring(b.id, 'variable_expense', 'Elektrik', 1300, 8) from budgets b where b.name = 'Yeni';
select 'add_recurring: 12 aylık tekrarlar üretildi' t,
       (select count(*) from recurring_occurrences o join recurring_items i on i.id = o.item_id where i.name = 'Telefon' and i.budget_id = b.id) = 12
   and (select bool_and(o.statement_id is not null) from recurring_occurrences o join recurring_items i on i.id = o.item_id where i.name = 'Telefon' and i.budget_id = b.id)
   and (select estimate_method = 'avg3' from recurring_items i where i.name = 'Elektrik' and i.budget_id = b.id) ok
  from budgets b where b.name = 'Yeni';
select 'add_recurring: günü geçmişse ilk tekrar gelecek ay, 12 tekrar kalır' t,
       (select min(o.due_date) >= current_date from recurring_occurrences o join recurring_items i on i.id = o.item_id where i.name = 'Telefon' and i.budget_id = b.id)
   and (select r.remaining = 12 from recurring_overview(b.id) r where r.name = 'Telefon') ok
  from budgets b where b.name = 'Yeni';
select 'recurring_overview: 3 kalem, gelir önce' t, count(*) = 3 and (array_agg(r.name))[1] = 'Maaş'
   and bool_and(r.next_due is not null and r.next_amount > 0) ok
  from budgets b, recurring_overview(b.id) r where b.name = 'Yeni';
select 'add_recurring: projeksiyona girdi' t, p.income = 60000 and p.variable = 1300 ok
  from budgets b, budget_projection(b.id, 2) p where b.name = 'Yeni' and p.period_start > current_date;
select 'add_recurring: sıfır tutar reddedilir' t,
       raises(format('select add_recurring(%L, ''income'', ''X'', 0, 1)', b.id)) ok from budgets b where b.name = 'Yeni';
-- taksit ve harcama girişi
select add_installment_plan(b.id, a.id, 'Telefon cihazı', current_date, 6, 12000.10)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Bonus' where b.name = 'Yeni';
select 'add_installment_plan: 6 taksit, kuruş farkı ilkinde, ekstrelere bağlı' t,
       count(*) = 6 and sum(i.amount) = 12000.10 and bool_and(i.statement_id is not null)
   and max(i.amount) filter (where i.seq = 1) = 2000.05 ok
  from installments i join installment_plans p on p.id = i.plan_id where p.description = 'Telefon cihazı';
select 'installment_overview: kalan tutar ve sıradaki tarih' t, o.remaining_amount = 12000.10 and o.next_due >= current_date
   and o.per_installment = 2000.01 and o.card_name = 'Bonus' ok
  from budgets b, installment_overview(b.id) o where b.name = 'Yeni';
select 'add_installment_plan: toplam ve aylık birlikte reddedilir' t,
       raises(format('select add_installment_plan(%L, %L, ''X'', current_date, 3, 100, 50)', b.id, a.id)) ok
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Bonus' where b.name = 'Yeni';
select add_transaction(b.id, 'expense', 450, current_date, null, c.id, 'Migros')
  from budgets b join categories c on c.budget_id = b.id and c.name = 'Market' where b.name = 'Yeni';
select add_transaction(b.id, 'expense', 300, current_date, a.id, c.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Bonus'
  join categories c on c.budget_id = b.id and c.name = 'Yeme-içme' where b.name = 'Yeni';
select 'add_transaction: nakit hesabı açıldı, kart harcaması ekstrede' t,
       (select count(*) from accounts a where a.budget_id = b.id and a.kind = 'bank') = 1
   and (select t.statement_id is null from transactions t where t.budget_id = b.id and t.description = 'Migros')
   and (select t.statement_id is not null from transactions t join accounts a on a.id = t.account_id
         where t.budget_id = b.id and a.name = 'Bonus') ok
  from budgets b where b.name = 'Yeni';
-- fatura tutarı: Elektrik (değişken, tahmin 1300) ilk ay 1500 geldi -> sonraki tahmin 1500
select set_occurrence_amount(o.id, 1500) from budgets b, occurrence_overview(b.id, current_date) o
 where b.name = 'Yeni' and o.name = 'Elektrik' and o.due_date = (select min(x.due_date) from occurrence_overview(b.id) x where x.name = 'Elektrik');
select 'set_occurrence_amount: ödendi, gelecek tahmin gerçeğe göre tazelendi' t,
       (select r.status = 'paid' and r.actual_amount = 1500 from recurring_occurrences r where r.item_id = i.id order by r.due_date limit 1)
   and (select r.expected_amount = 1500 from recurring_occurrences r where r.item_id = i.id order by r.due_date offset 1 limit 1) ok
  from recurring_items i join budgets b on b.id = i.budget_id where b.name = 'Yeni' and i.name = 'Elektrik';
select 'set_occurrence_amount: ödenen fatura yaklaşanlarda yok' t,
       not exists (select 1 from budgets b, upcoming_payments(b.id) u where b.name = 'Yeni' and u.title = 'Elektrik' and u.amount = 1500) ok;
select set_occurrence_amount(o.id, 950) from budgets b, occurrence_overview(b.id, current_date) o
 where b.name = 'Yeni' and o.name = 'Telefon' and o.due_date = (select min(x.due_date) from occurrence_overview(b.id) x where x.name = 'Telefon');
select 'set_occurrence_amount: karttan ödenen fatura ekstre toplamına yansır, durum planlı kalır' t,
       r.actual_amount = 950 and r.status = 'planned' and v.recurring = 950 ok
  from recurring_occurrences r join recurring_items i on i.id = r.item_id and i.name = 'Telefon'
  join budgets b on b.id = i.budget_id and b.name = 'Yeni' join v_statement_totals v on v.statement_id = r.statement_id
 where r.actual_amount is not null;
select skip_occurrence(r.id) from recurring_occurrences r join recurring_items i on i.id = r.item_id and i.name = 'Elektrik'
  join budgets b on b.id = i.budget_id and b.name = 'Yeni' order by r.due_date offset 1 limit 1;
select reset_occurrence(r.id) from recurring_occurrences r join recurring_items i on i.id = r.item_id and i.name = 'Elektrik'
  join budgets b on b.id = i.budget_id and b.name = 'Yeni' order by r.due_date limit 1;
select 'skip/reset: atlanan ay düşer, geri alınca tahmin ilk tutara döner' t,
       (select r.status = 'skipped' from recurring_occurrences r where r.item_id = i.id order by r.due_date offset 1 limit 1)
   and (select r.status = 'planned' and r.actual_amount is null and r.expected_amount = 1300 from recurring_occurrences r where r.item_id = i.id order by r.due_date limit 1)
   and (select r.expected_amount = 1300 from recurring_occurrences r where r.item_id = i.id order by r.due_date offset 2 limit 1) ok
  from recurring_items i join budgets b on b.id = i.budget_id where b.name = 'Yeni' and i.name = 'Elektrik';

-- düzenleme: kart günü 12 -> 15, ekstreler yeniden bağlanır; sonra geri alınır
select update_card(a.id, 'Bonus Plus', 15, null, 60000, '9999', 0.3)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Bonus' where b.name = 'Yeni';
select 'update_card: ad/limit/oran, harcama ve taksitler yeni son ödeme gününe bağlı' t,
       a.name = 'Bonus Plus' and cc.credit_limit = 60000 and cc.last4 = '9999' and cc.min_payment_rate = 0.3
   and (select bool_and(extract(day from s.original_due_date) = 15) from transactions t join card_statements s on s.id = t.statement_id
         where t.account_id = a.id and t.kind = 'expense')
   and (select bool_and(extract(day from s.original_due_date) = 15) from installments i join card_statements s on s.id = i.statement_id
         join installment_plans p on p.id = i.plan_id where p.card_account_id = a.id)
   and not exists (select 1 from card_statements s where s.card_account_id = a.id and extract(day from s.original_due_date) = 12) ok
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Bonus Plus' join credit_cards cc on cc.account_id = a.id
 where b.name = 'Yeni';
select update_card(a.id, 'Bonus', 12, null, 50000, '4321', null)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Bonus Plus' where b.name = 'Yeni';

-- düzenleme: Elektrik günü 8 -> 10; Telefon 12 ay -> 6 ay
select update_recurring(i.id, 'Elektrik', 1300, 10) from recurring_items i join budgets b on b.id = i.budget_id
 where b.name = 'Yeni' and i.name = 'Elektrik';
select update_recurring(i.id, 'Telefon', 900, 20, 6, i.account_id) from recurring_items i join budgets b on b.id = i.budget_id
 where b.name = 'Yeni' and i.name = 'Telefon';
select 'update_recurring: gün değişti, geleceğe çift kayıt yok; süre kısaldı' t,
       (select count(*) from recurring_occurrences o where o.item_id = e.id and o.status = 'planned' and extract(day from o.due_date) = 8) = 0
   and (select count(*) from recurring_occurrences o where o.item_id = e.id and o.status = 'planned' and extract(day from o.due_date) = 10) >= 11
   and (select count(*) from recurring_occurrences o where o.item_id = tl.id) = 6
   and (select bool_and(o.statement_id is not null) from recurring_occurrences o where o.item_id = tl.id) ok
  from recurring_items e join budgets b on b.id = e.budget_id and b.name = 'Yeni'
  join recurring_items tl on tl.budget_id = b.id and tl.name = 'Telefon' where e.name = 'Elektrik';

-- düzenleme: harcama ve taksit
select update_transaction(t.id, 'expense', 500, current_date - 1, null, c.id, 'Migros (düzeltildi)')
  from transactions t join budgets b on b.id = t.budget_id and b.name = 'Yeni'
  join categories c on c.budget_id = b.id and c.name = 'Yeme-içme' where t.description = 'Migros';
select 'update_transaction: tutar, tarih, kategori, not' t,
       t.amount = 500 and t.amount_base = 500 and t.occurred_on = current_date - 1 and c.name = 'Yeme-içme' and t.statement_id is null ok
  from transactions t join categories c on c.id = t.category_id where t.description = 'Migros (düzeltildi)';
select update_transaction(t.id, 'expense', 500, current_date - 1, null, t.category_id, 'Migros (düzeltildi)', '14:35:47')
  from transactions t where t.description = 'Migros (düzeltildi)';
select 'update_transaction: saat dakikaya yuvarlanarak saklanır, tarih değişmez' t,
       t.occurred_time = '14:35' and t.occurred_on = current_date - 1 ok
  from transactions t where t.description = 'Migros (düzeltildi)';
select update_installment_plan(p.id, p.card_account_id, 'Telefon cihazı', p.purchase_date, 3, 12000.10)
  from installment_plans p where p.description = 'Telefon cihazı';
select 'update_installment_plan: 3 taksite indi, toplam korunur' t,
       count(*) = 3 and sum(i.amount) = 12000.10 ok
  from installments i join installment_plans p on p.id = i.plan_id where p.description = 'Telefon cihazı';
select update_installment_plan(p.id, p.card_account_id, 'Telefon cihazı', p.purchase_date, 6, 12000.10)
  from installment_plans p where p.description = 'Telefon cihazı';
select update_budget_settings(b.id, 'Yeni Ev', 1) from budgets b where b.name = 'Yeni';
select 'update_budget_settings: ad ve devir günü' t, count(*) = 1 ok from budgets b where b.name = 'Yeni Ev' and b.period_start_day = 1;
select update_budget_settings(b.id, 'Yeni', 15) from budgets b where b.name = 'Yeni Ev';

create temp table _load as select b.id budget, sum(p.card_debt) total from budgets b, budget_projection(b.id, 6) p where b.name = 'Yeni' group by b.id;
-- ekstre ödemesi (Bonus: bu döngüde en az 1. taksit 2000,05 + kart harcaması 300; ayın gününe göre karttan çekilen düzenli ödemeler de girebilir)
select pay_statement(o.id) from budgets b, statement_overview(b.id) o
 where b.name = 'Yeni' and o.card_name = 'Bonus' and o.statement_date = (select min(statement_date) from statement_overview(b.id));
select 'pay_statement: tamamı ödendi, ödeme toplama girmez' t,
       o.total >= 2300.05 and o.paid = o.total and o.remaining = 0 and o.phase = 'paid' ok
  from budgets b, statement_overview(b.id) o
 where b.name = 'Yeni' and o.statement_date = (select min(statement_date) from statement_overview(b.id));
select 'projeksiyon: ödenen ekstre yükten düşmez, ödendiği dönemde sayılır' t,
       (select sum(card_debt) from budget_projection(budget, 6)) = total
   and (select sum(amount) from budget_projection_items(budget, 6) where part = 'card_debt') = total
   and exists (select 1 from budget_projection_items(budget, 1) where part = 'card_debt' and (detail ->> 'paid')::numeric = amount) ok
  from _load;
select 'pay_statement: ödenen ekstre yaklaşanlarda yok' t,
       not exists (select 1 from budgets b, upcoming_payments(b.id) u, statement_overview(b.id) o
                    where b.name = 'Yeni' and u.kind = 'card_due' and u.due_date = o.due_date and o.phase = 'paid') ok;
select pay_statement(o.id, 500) from budgets b, statement_overview(b.id) o
 where b.name = 'Yeni' and o.phase <> 'paid' and o.statement_date = (select min(x.statement_date) from statement_overview(b.id) x where x.phase <> 'paid');
select 'pay_statement: kısmi ödeme, kalan yaklaşanlarda' t,
       o.paid = 500 and o.remaining = o.total - 500
   and exists (select 1 from upcoming_payments(b.id, current_date, 120) u where u.kind = 'card_due' and u.due_date = o.due_date and u.amount = o.remaining)
   and (select status = 'partially_paid' from card_statements where id = o.id) ok
  from budgets b, statement_overview(b.id) o where b.name = 'Yeni' and o.paid = 500;
select undo_statement_payments(o.id) from budgets b, statement_overview(b.id) o where b.name = 'Yeni' and o.paid = 500;
select 'undo_statement_payments: ödeme geri alındı' t,
       count(*) filter (where o.paid > 0) = 1 and (select count(*) from transactions t where t.kind = 'card_payment' and t.budget_id = b.id) = 1 ok
  from budgets b, statement_overview(b.id) o where b.name = 'Yeni' group by b.id;
select 'pay_statement: ödenecek tutar yoksa reddedilir' t,
       raises(format('select pay_statement(%L)', o.id)) ok
  from budgets b, statement_overview(b.id) o where b.name = 'Yeni' and o.phase = 'paid';
select error_of(format('delete from accounts where id = %L', a.id))
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Bonus' where b.name = 'Yeni';
select 'kart silinince taksit ve harcamaları da silinir' t,
       not exists (select 1 from accounts a where a.name = 'Bonus' and a.budget_id = b.id)
   and not exists (select 1 from installment_plans p where p.description = 'Telefon cihazı')
   and (select count(*) from transactions t where t.budget_id = b.id and t.kind = 'expense') = 1 ok
  from budgets b where b.name = 'Yeni';
-- ---- Faz 1: hesaplar, transfer, bakiye, nakit akışı (ayrı bütçe) ----
select create_budget('Nakit', 1);
select add_account(b.id, 'bank', 'Vadesiz', 10000, 5000, 0.0425) from budgets b where b.name = 'Nakit';
select add_account(b.id, 'cash', 'Cüzdan', 500) from budgets b where b.name = 'Nakit';
select add_transaction(b.id, 'expense', 300, current_date, a.id, c.id, 'Simit')
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Cüzdan'
  join categories c on c.budget_id = b.id and c.name = 'Yeme-içme' where b.name = 'Nakit';
select add_transfer(v.id, c.id, 2000, current_date, 'ATM')
  from budgets b join accounts v on v.budget_id = b.id and v.name = 'Vadesiz' join accounts c on c.budget_id = b.id and c.name = 'Cüzdan'
 where b.name = 'Nakit';
select 'hesap: açılış, harcama ve transfer bakiyeye yansır' t,
       (select o.balance = 8000 and o.overdraft_limit = 5000 and o.is_default from account_overview(b.id) o where o.name = 'Vadesiz')
   and (select o.balance = 2200 and o.kind = 'cash' from account_overview(b.id) o where o.name = 'Cüzdan') ok
  from budgets b where b.name = 'Nakit';
select set_account_balance(a.id, 7500) from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit' where a.name = 'Vadesiz';
select 'hesap: bakiyeyi güncelle bankadaki rakama eşitler' t,
       account_balance(a.id) = 7500 and a.balance_checked_on = current_date ok
  from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit' where a.name = 'Vadesiz';
select add_recurring(b.id, 'fixed_expense', 'Kira', 12000, extract(day from current_date + 3)::int, current_date, null, a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Vadesiz' where b.name = 'Nakit';
select add_recurring(b.id, 'income', 'Maaş', 6000, extract(day from current_date + 10)::int, current_date, null, a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Vadesiz' where b.name = 'Nakit';
select 'nakit akışı: kira günü -2.300 (KMH), maaşla 3.700' t,
       (select f.balance = -2300 from cash_flow(b.id, current_date, 20) f where f.title = 'Kira' and f.day = current_date + 3)
   and (select f.balance = 3700 from cash_flow(b.id, current_date, 20) f where f.title = 'Maaş' and f.day = current_date + 10)
   and (select l.balance = 9700 and l.overdraft_limit = 5000 from liquidity(b.id) l) ok
  from budgets b where b.name = 'Nakit';
select set_occurrence_amount(o.id, 12000) from recurring_occurrences o join recurring_items i on i.id = o.item_id and i.name = 'Kira'
  join budgets b on b.id = i.budget_id and b.name = 'Nakit' where o.due_date = current_date + 3;
select 'nakit akışı: erken ödendi işaretlenen kira yine vade gününde sayılır' t,
       (select f.balance = -2300 from cash_flow(b.id, current_date, 20) f where f.title = 'Kira') ok
  from budgets b where b.name = 'Nakit';
select 'hesap: ödenen kira vade gününde bakiyeden düşer' t,
       account_balance(a.id, current_date + 3) = 7500 - 12000 ok
  from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit' where a.name = 'Vadesiz';
select add_card(b.id, 'Nakit Kartı', 5) from budgets b where b.name = 'Nakit';
select 'gelir kredi kartına yatamaz, aynı hesaba transfer olmaz' t,
       raises(format('select add_recurring(%L, ''income'', ''X'', 100, 1, current_date, null, %L)', b.id, k.id))
   and raises(format('select add_transfer(%L, %L, 10)', a.id, a.id))
   and raises(format('select add_transfer(%L, %L, 10)', a.id, k.id)) ok
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Vadesiz'
  join accounts k on k.budget_id = b.id and k.name = 'Nakit Kartı' where b.name = 'Nakit';

-- ---- Faz 2: krediler ----
select add_loan(b.id, 'İhtiyaç', 100000, 4500, 36, current_date + 5, 0.0399, 'Garanti', 'consumer', a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Vadesiz' where b.name = 'Nakit';
select 'kredi: 36 taksit planlandı, iş gününe kayar, nakit akışında' t,
       (select count(*) from recurring_occurrences o join loans l on l.recurring_item_id = o.item_id where l.name = 'İhtiyaç') = 36
   and (select bool_and(i.shift_to_business_day and i.amount = 4500) from recurring_items i join loans l on l.recurring_item_id = i.id where l.name = 'İhtiyaç')
   and (select o.paid_count = 0 and o.next_due >= current_date + 5 and o.account_name = 'Vadesiz' from loan_overview(b.id) o where o.name = 'İhtiyaç')
   and exists (select 1 from cash_flow(b.id, current_date, 20) f where f.title = 'İhtiyaç' and f.amount = -4500) ok
  from budgets b where b.name = 'Nakit';
select add_loan(b.id, 'Taşıt', 300000, 15000, 12, (current_date - interval '2 months 10 days')::date, null, null, 'vehicle', a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Vadesiz' where b.name = 'Nakit';
select 'kredi: eklenmeden önce vadesi geçen taksitler ödenmiş sayılır, tekrar üretilmez' t,
       (select o.paid_count = 3 from loan_overview(b.id) o where o.name = 'Taşıt')
   and (select count(*) from recurring_occurrences r join loans l on l.recurring_item_id = r.item_id where l.name = 'Taşıt') = 9 ok
  from budgets b where b.name = 'Nakit';
select set_occurrence_amount(o.id, 15000) from recurring_occurrences o join loans l on l.recurring_item_id = o.item_id
 where l.name = 'Taşıt' and o.due_date = (select min(x.due_date) from recurring_occurrences x where x.item_id = l.recurring_item_id);
select 'kredi: taksit ödendi işaretlenince geçmiş aylar geri gelmez' t,
       (select o.paid_count = 4 from loan_overview(b.id) o where o.name = 'Taşıt')
   and (select count(*) from recurring_occurrences r join loans l on l.recurring_item_id = r.item_id where l.name = 'Taşıt') = 9 ok
  from budgets b where b.name = 'Nakit';
select close_loan(l.id, current_date + 20, 90000) from loans l join budgets b on b.id = l.budget_id and b.name = 'Nakit' where l.name = 'İhtiyaç';
select 'kredi: erken kapama, sonraki taksitler silinir, tek ödeme düşer' t,
       l.closed_on = current_date + 20
   and not exists (select 1 from recurring_occurrences o where o.item_id = l.recurring_item_id and o.due_date >= current_date + 20)
   and exists (select 1 from transactions t where t.description = 'Kredi kapama: İhtiyaç' and t.amount = 90000) ok
  from loans l join budgets b on b.id = l.budget_id and b.name = 'Nakit' where l.name = 'İhtiyaç';

-- ---- Faz 2: kişisel borç / alacak ----
select add_debt(b.id, 'Ahmet', 'lent', 5000, current_date, current_date + 7, a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Vadesiz' where b.name = 'Nakit';
select add_debt_payment(d.id, 2000) from personal_debts d where d.person = 'Ahmet';
select add_debt(b.id, 'Ayşe', 'borrowed', 1000, current_date, null, a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Cüzdan' where b.name = 'Nakit';
select 'borç/alacak: verilen hesaptan düşer, tahsilat geri ekler, alınan hesaba girer' t,
       (select account_balance(a.id) = 7500 - 5000 + 2000 from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit' where a.name = 'Vadesiz')
   and (select account_balance(a.id) = 2200 + 1000 from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit' where a.name = 'Cüzdan')
   and (select o.remaining = 3000 and o.paid = 2000 from budgets b, debt_overview(b.id) o where b.name = 'Nakit' and o.person = 'Ahmet') ok;
select 'borç/alacak: vadesi gelen alacak yaklaşanlarda ve nakit akışında' t,
       exists (select 1 from budgets b, upcoming_payments(b.id) u where b.name = 'Nakit' and u.kind = 'debt_in' and u.title = 'Ahmet · alacak' and u.amount = 3000)
   and exists (select 1 from budgets b, cash_flow(b.id, current_date, 20) f where b.name = 'Nakit' and f.kind = 'debt_in' and f.amount = 3000) ok;
select 'nakit akışı: bugünkü borç verme ve tahsilat akışta; akış bugünkü bakiyeyle tutarlı' t,
       exists (select 1 from cash_flow(b.id, current_date, 20) f where f.kind = 'debt_issue' and f.amount = -5000)
   and exists (select 1 from cash_flow(b.id, current_date, 20) f where f.kind = 'debt_payment' and f.amount = 2000)
   and (select f.balance from cash_flow(b.id, current_date, 0) f order by f.day desc, f.amount limit 1)
       = (select l.balance from liquidity(b.id) l) ok
  from budgets b where b.name = 'Nakit';
select 'borç/alacak: kalandan fazla tahsilat reddedilir' t,
       raises(format('select add_debt_payment(%L, 3500)', d.id)) ok from personal_debts d where d.person = 'Ahmet';

-- ---- Faz 3: dönemsel kalemler ----
select add_recurring(b.id, 'fixed_expense', 'Araç kaskosu', 12000, 15, current_date + 40, null, null, null, false, 12)
  from budgets b where b.name = 'Nakit';
select add_recurring(b.id, 'fixed_expense', 'Aidat (3 aylık)', 1500, 5, current_date, 4, null, null, false, 3)
  from budgets b where b.name = 'Nakit';
select 'dönemsel: yıllık araç kaskosu yılda bir, 15inde' t,
       (select count(*) >= 2 and bool_and(extract(day from o.due_date) = 15)
               and (array_agg(o.due_date order by o.due_date))[2] = ((array_agg(o.due_date order by o.due_date))[1] + interval '12 months')::date
               and min(o.due_date) = (date_trunc('month', current_date + 40) + interval '14 days')::date
          from recurring_occurrences o join recurring_items i on i.id = o.item_id where i.name = 'Araç kaskosu') ok;
select 'dönemsel: 3 ayda bir, 4 kez' t,
       (select count(*) = 4 and max(o.due_date) = (min(o.due_date) + interval '9 months')::date
          from recurring_occurrences o join recurring_items i on i.id = o.item_id where i.name = 'Aidat (3 aylık)') ok;
select update_recurring(i.id, 'Araç kaskosu', 12000, 15, null, null, 6) from recurring_items i where i.name = 'Araç kaskosu';
select 'dönemsel: yıllıktan 6 aylığa geçince gelecek tekrarlar yeniden üretilir' t,
       (select count(*) >= 3 and bool_and(o.due_date >= current_date)
               and (array_agg(o.due_date order by o.due_date))[2] = ((array_agg(o.due_date order by o.due_date))[1] + interval '6 months')::date
          from recurring_occurrences o join recurring_items i on i.id = o.item_id where i.name = 'Araç kaskosu') ok;
select 'dönemsel: liste sıklığı döner, krediler gelir/ödeme listesinde yok' t,
       exists (select 1 from budgets b, recurring_overview(b.id) r where b.name = 'Nakit' and r.name = 'Araç kaskosu' and r.interval_months = 6)
   and not exists (select 1 from budgets b, recurring_overview(b.id) r where b.name = 'Nakit' and r.name = 'Taşıt') ok;

-- ---- Faz 3: tek seferlik planlı gider / gelir ----
select add_planned(b.id, 'expense', 'Kombi bakımı', 3000, current_date + 3) from budgets b where b.name = 'Nakit';
select add_planned(b.id, 'expense', 'Diş tedavisi', 8000, current_date + 5, 'possible') from budgets b where b.name = 'Nakit';
select add_planned(b.id, 'income', 'Prim', 10000, current_date + 6) from budgets b where b.name = 'Nakit';
select 'planlı: beklenen gider nakit akışında ve yaklaşanlarda; "belki" nakit akışında yok' t,
       exists (select 1 from cash_flow(b.id, current_date, 10) f where f.kind = 'planned_out' and f.title = 'Kombi bakımı' and f.amount = -3000)
   and exists (select 1 from cash_flow(b.id, current_date, 10) f where f.kind = 'planned_in' and f.amount = 10000)
   and not exists (select 1 from cash_flow(b.id, current_date, 10) f where f.title = 'Diş tedavisi')
   and exists (select 1 from upcoming_payments(b.id) u where u.kind = 'planned' and u.title = 'Kombi bakımı' and u.amount = 3000) ok
  from budgets b where b.name = 'Nakit';
select 'planlı: projeksiyonda beklenenler net''e dahil, "belki" ayrı' t,
       (select sum(p.planned_expense) = 3000 and sum(p.planned_income) = 10000 and sum(p.possible_net) = -8000
               and bool_and(p.net = p.income + p.planned_income - p.fixed - p.variable - p.installments - p.estimated_spending - p.planned_expense)
          from budget_projection(b.id, 3) p) ok
  from budgets b where b.name = 'Nakit';
select complete_planned(p.id, 3200, current_date) from planned_items p where p.name = 'Kombi bakımı';
select 'planlı: gerçekleşince işlem oluşur, akıştan düşer, projeksiyonda gerçek tutar' t,
       exists (select 1 from transactions t join planned_items p on p.transaction_id = t.id
                where p.name = 'Kombi bakımı' and t.amount = 3200 and t.kind = 'expense')
   and not exists (select 1 from cash_flow(b.id, current_date + 1, 10) f where f.kind = 'planned_out')
   and (select sum(p.planned_expense) = 3200 from budget_projection(b.id, 3) p) ok
  from budgets b where b.name = 'Nakit';
select reopen_planned(p.id) from planned_items p where p.name = 'Kombi bakımı';
select 'planlı: geri alınca işlem silinir, kalem yeniden planlı' t,
       (select p.transaction_id is null from planned_items p where p.name = 'Kombi bakımı')
   and not exists (select 1 from transactions t where t.description = 'Kombi bakımı') ok;
select 'planlı: gelir kredi kartına yazılamaz, sıfır tutar reddedilir' t,
       raises(format('select add_planned(%L, ''income'', ''X'', 100, current_date, ''expected'', %L)', b.id, cc.account_id))
   and raises(format('select add_planned(%L, ''expense'', ''X'', 0, current_date)', b.id)) ok
  from credit_cards cc join budgets b on b.id = cc.budget_id limit 1;

-- ---- Faz 4: vadeli hesap ----
select add_deposit(b.id, '32 gün vadeli', 10000, 0.45, current_date, current_date + 32, 0.15, a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Vadesiz' where b.name = 'Nakit';
select 'vadeli: vadesizden aktarılır, beklenen net faiz hesaplanır, nakit akışına girmez' t,
       exists (select 1 from transactions t join accounts f on f.id = t.account_id and f.name = 'Vadesiz'
                 join accounts d on d.id = t.counter_account_id and d.name = '32 gün vadeli' where t.amount = 10000)
   and (select o.balance = 10000 and o.expected_interest = round(10000 * 0.45 * 32 / 365.0 * 0.85, 2) and o.days_left = 32
          from deposit_overview(b.id) o where o.name = '32 gün vadeli')
   and not exists (select 1 from accounts a where a.name = '32 gün vadeli' and a.id = find_default_cash_account(b.id))
   and (select l.balance from liquidity(b.id) l) = (select sum(account_balance(a.id)) from accounts a
                                                      where a.budget_id = b.id and a.kind in ('bank', 'cash')) ok
  from budgets b where b.name = 'Nakit';
select 'vadeli: vade sonu yaklaşanlarda (bakiye + faiz)' t,
       exists (select 1 from budgets b, upcoming_payments(b.id, current_date, 40) u
                where b.name = 'Nakit' and u.kind = 'deposit_due' and u.title = '32 gün vadeli'
                  and u.amount = 10000 + round(10000 * 0.45 * 32 / 365.0 * 0.85, 2)) ok;
select mature_deposit(a.id, 335.34, current_date, current_date + 64) from accounts a where a.name = '32 gün vadeli';
select 'vadeli: vade sonu faiz işlenir, yeni vadeye yenilenir' t,
       (select o.balance = 10335.34 and o.deposit_end = current_date + 64 from budgets b, deposit_overview(b.id) o
         where b.name = 'Nakit' and o.name = '32 gün vadeli') ok;
select mature_deposit(d.id, 0, current_date, null, null, v.id)
  from accounts d join accounts v on v.budget_id = d.budget_id and v.name = 'Vadesiz' where d.name = '32 gün vadeli';
select 'vadeli: kapatınca bakiye vadesize döner, hesap arşivlenir' t,
       (select a.is_archived and account_balance(a.id) = 0 from accounts a where a.name = '32 gün vadeli')
   and exists (select 1 from transactions t join accounts d on d.id = t.account_id and d.name = '32 gün vadeli'
                where t.kind = 'transfer' and t.amount = 10335.34)
   and not exists (select 1 from budgets b, deposit_overview(b.id) o where b.name = 'Nakit') ok;
select 'vadeli: vade başlangıçtan önce olamaz, ya yenileme ya aktarma seçilir' t,
       raises(format('select add_deposit(%L, ''X'', 100, 0.4, current_date, current_date - 1)', b.id))
   and raises(format('select mature_deposit(%L, 0)', (select id from accounts where name = '32 gün vadeli'))) ok
  from budgets b where b.name = 'Nakit';

-- ---- Faz 4: döviz / altın, hedef, net varlık ----
select save_holding(b.id, 'fx', 'Dolar', 'USD', 100, 40) from budgets b where b.name = 'Nakit';
select save_holding(b.id, 'fx', 'Dolar (yastık altı)', 'usd', 50, 40) from budgets b where b.name = 'Nakit';
select save_holding(b.id, 'gold', 'Gram altın', 'gram', 10, 4000, current_date, 35000) from budgets b where b.name = 'Nakit';
select set_holding_price(h.id, 42) from holdings h where h.name = 'Dolar';
select 'varlık: aynı birimin fiyatı birlikte güncellenir' t,
       (select bool_and(h.unit_price = 42) from holdings h where h.unit ilike 'usd')
   and (select h.unit_price = 4000 from holdings h where h.name = 'Gram altın') ok;
select save_goal(b.id, 'Tatil', 20000, (date_trunc('month', current_date) + interval '10 months')::date, null, 5000)
  from budgets b where b.name = 'Nakit';
select 'hedef: kalan tutar kalan aylara bölünür' t,
       (select o.current_amount = 5000 and o.months_left between 9 and 10
               and o.monthly_needed = round(15000.0 / o.months_left, 2)
          from budgets b, goal_overview(b.id) o where b.name = 'Nakit' and o.name = 'Tatil') ok;
select 'net varlık: nakit, varlıklar, alacak ve borç parçaları' t,
       (select sum(amount) filter (where part = 'holdings') = 150 * 42 + 10 * 4000
           and sum(amount) filter (where part = 'receivables') = 3000
           and sum(amount) filter (where part = 'payables') = -1000
           and sum(amount) filter (where part = 'deposits') = 0
           and sum(amount) filter (where part = 'cards') = 0
           and sum(amount) filter (where part = 'liquid') = (select l.balance from liquidity(b.id) l)
          from net_worth_parts(b.id)) ok
  from budgets b where b.name = 'Nakit';
select 'net varlık: kesilmemiş ekstrelerdeki gelecek düzenli ödemeler kart borcuna sayılmaz' t,
       (select -n.amount from net_worth_parts(b.id) n where n.part = 'cards')
       = (select sum(d.debt) from card_debts(b.id) d)
   and (select -n.amount from net_worth_parts(b.id) n where n.part = 'cards')
       < (select sum(t.remaining) from v_statement_totals t join card_statements s on s.id = t.statement_id where t.budget_id = b.id and s.status <> 'paid') ok
  from budgets b where exists (select 1 from recurring_items i join credit_cards c on c.account_id = i.account_id where i.budget_id = b.id)
 limit 1;

-- ---- otomatik kurlar (ağ yok: örnek yanıtlar elle işlenir) ----
reset role;
select 'kurlar: TCMB XML ayrıştırılır, birimli kur (JPY 100) bölünür, boş kur atlanır' t,
       (select count(*) = 2 and bool_and(rate_date = '2026-11-30')
               and max(price) filter (where code = 'USD') = 50.7195
               and max(price) filter (where code = 'JPY') = 0.316863
               and max(name) filter (where code = 'USD') = 'Amerikan doları'
          from parse_tcmb('<?xml version="1.0" encoding="UTF-8"?><Tarih_Date Tarih="30.11.2026" Date="11/30/2026">'
            || '<Currency Kod="USD" CurrencyCode="USD"><Unit>1</Unit><Isim>ABD DOLARI</Isim><ForexBuying>50.7195</ForexBuying></Currency>'
            || '<Currency Kod="JPY" CurrencyCode="JPY"><Unit>100</Unit><Isim>JAPON YENİ</Isim><ForexBuying>31.6863</ForexBuying></Currency>'
            || '<Currency Kod="XDR" CurrencyCode="XDR"><Unit>1</Unit><Isim>ÖZEL ÇEKME HAKKI</Isim><ForexBuying></ForexBuying></Currency>'
            || '</Tarih_Date>')) ok;
select 'kurlar: piyasa altın JSON ayrıştırılır, alış yoksa satış kullanılır' t,
       (select count(*) = 2 and max(price) filter (where code = 'GRAM') = 5968.68
               and max(price) filter (where code = 'CEYREK') = 10036 and bool_and(rate_date = '2026-12-01')
          from parse_truncgil('{"Update_Date":"2026-12-01 13:44:01","GRA":{"Buying":5968.68,"Selling":5969.55},'
            || '"CEYREKALTIN":{"Buying":0,"Selling":10036},"USD":{"Buying":50.8,"Type":"Currency"}}')) ok;
insert into net._http_response (id, status_code, content) values
  (-101, 200, '<?xml version="1.0" encoding="UTF-8"?><Tarih_Date Tarih="30.11.2026"><Currency CurrencyCode="USD"><Unit>1</Unit><ForexBuying>51.5</ForexBuying></Currency></Tarih_Date>'),
  (-102, 200, '{"Update_Date":"2026-12-01 13:44:01","GRA":{"Buying":6000,"Selling":6001}}'),
  (-103, 500, 'hata');
-- sunucuda bekleyen gerçek yanıtlar bu testi etkilemesin (değişiklikler zaten geri alınır)
update rate_fetches set processed_at = now() where processed_at is null;
insert into rate_fetches (request_id, source) values (-101, 'tcmb'), (-102, 'truncgil'), (-103, 'goldapi');
set role authenticated;
select save_holding(b.id, 'fx', 'Dolar (otomatik)', 'USD', 10, null, current_date, null, null, null, 'USD')
  from budgets b where b.name = 'Nakit';
select save_holding(b.id, 'gold', 'Gram altın (otomatik)', 'gram', 2, null, current_date, null, null, null, 'GRAM')
  from budgets b where b.name = 'Nakit';
reset role;
select apply_market_rates();
select 'kurlar: yanıtlar işlenir, otomatik fiyatlı varlıklar güncellenir, hatalı yanıt atlanır' t,
       (select unit_price = 51.5 and price_on = '2026-11-30' from holdings where name = 'Dolar (otomatik)')
   and (select unit_price = 6000 from holdings where name = 'Gram altın (otomatik)')
   and (select unit_price = 42 from holdings where name = 'Dolar')
   and (select count(*) = 3 and count(*) filter (where ok) = 2 from rate_fetches where request_id < 0) ok;
set role authenticated;
select set_holding_price(h.id, 55) from holdings h where h.name = 'Dolar (otomatik)';
select 'kurlar: elle fiyat girilince otomatik güncelleme kapanır' t,
       (select price_code is null and unit_price = 55 from holdings where name = 'Dolar (otomatik)') ok;
select 'kurlar: alınmamış kura bağlanamaz; kurlar herkese okunur, yazılamaz' t,
       raises(format('select save_holding(%L, ''fx'', ''X'', ''XYZ'', 1, null, current_date, null, null, null, ''XYZ'')', b.id))
   and exists (select 1 from market_rates where code = 'USD')
   and raises('insert into market_rates (code, name, kind, unit, price, source, rate_date) values (''Z'', ''Z'', ''fx'', ''Z'', 1, ''x'', current_date)') ok
  from budgets b where b.name = 'Nakit';

-- ---- özet ekranı kurları ----
select 'kurlar: seçim yoksa varsayılan liste (dolar, euro, gram, çeyrek)' t,
       (select array_agg(code order by ord) from (select code, row_number() over () ord from my_rates()) x)
       = (select array_agg(c order by o) from unnest(array['USD', 'EUR', 'GRAM', 'CEYREK']) with ordinality u(c, o)
           where exists (select 1 from market_rates m where m.code = u.c))
   and (select bool_and(is_default) from my_rates()) ok;
select set_rate_watchlist(array['GRAM', 'USD', 'YOK']);
select 'kurlar: seçilen liste sırasıyla döner, bilinmeyen kod atlanır' t,
       (select array_agg(code) from my_rates()) = array['GRAM', 'USD'] and not (select bool_or(is_default) from my_rates()) ok;
reset role;
select upsert_market_rate('ZZTEST', 'Deneme', 'fx', 'ZZ', 10, 'x', current_date - 1);
select upsert_market_rate('ZZTEST', 'Deneme', 'fx', 'ZZ', 11, 'x', current_date);
select upsert_market_rate('ZZTEST', 'Deneme', 'fx', 'ZZ', 12, 'x', current_date);
select 'kurlar: gün değişince önceki fiyat saklanır, gün içi güncelleme önceki günü bozmaz' t,
       (select prev_price = 10 and prev_date = current_date - 1 and price = 12 from market_rates where code = 'ZZTEST') ok;
set role authenticated;
select set_rate_watchlist(array['ZZTEST']);
select 'kurlar: değişim yüzdesi hesaplanır' t, (select change_pct = 20 from my_rates() where code = 'ZZTEST') ok;

-- ---- kategori ve alt kategori ----
select add_category(b.id, 'expense', 'Manav', c.id) from budgets b join categories c on c.budget_id = b.id and c.name = 'Market' where b.name = 'Nakit';
select add_category(b.id, 'expense', 'Evcil hayvan') from budgets b where b.name = 'Nakit';
select 'kategori: alt kategori eklenir, ağaçta üst kategorisinin hemen altında' t,
       (select o.depth = 1 and o.parent_id = (select id from categories where name = 'Market' and budget_id = b.id)
          from category_tree(b.id) o where o.name = 'Manav')
   and (select array_agg(o.name order by ord) from (select o.name, row_number() over () ord from category_tree(b.id) o) o
         where o.name in ('Market', 'Manav')) = array['Market', 'Manav']
   and (select bool_and(kind = 'expense') from (select kind, row_number() over () r from category_tree(b.id)) x where r = 1) ok
  from budgets b where b.name = 'Nakit';
select 'kategori: aynı ad, alt kategorinin altı, gelir altına gider reddedilir' t,
       raises(format('select add_category(%L, ''expense'', ''market'')', b.id))
   and raises(format('select add_category(%L, ''expense'', ''X'', %L)', b.id, (select id from categories where name = 'Manav' and budget_id = b.id)))
   and raises(format('select add_category(%L, ''expense'', ''X'', %L)', b.id, (select id from categories where name = 'Maaş' and budget_id = b.id))) ok
  from budgets b where b.name = 'Nakit';
select add_transaction(b.id, 'expense', 300, current_date, null, (select id from categories where name = 'Manav' and budget_id = b.id))
  from budgets b where b.name = 'Nakit';
select 'kategori: alt kategori harcaması üst kategorinin projeksiyondaki gerçekleşenine girer' t,
       (select p.estimated_spending >= 300 from budget_projection(b.id, 1) p) ok
  from budgets b where b.name = 'Nakit';
select update_category(c.id, 'Manav ve pazar', c.parent_id) from categories c where c.name = 'Manav';
select move_category(c.id, -1) from categories c join budgets b on b.id = c.budget_id and b.name = 'Nakit' where c.name = 'Evcil hayvan';
select 'kategori: yeniden adlandırılır, sırası yukarı taşınır' t,
       exists (select 1 from categories where name = 'Manav ve pazar')
   and (select c.sort_order < d.sort_order from categories c, categories d
         where c.name = 'Evcil hayvan' and d.name = 'Diğer' and d.budget_id = c.budget_id) ok;
select delete_category(c.id, d.id) from categories c join categories d on d.budget_id = c.budget_id and d.name = 'Diğer' and d.kind = 'expense'
 where c.name = 'Market' and c.budget_id = (select id from budgets where name = 'Nakit');
select 'kategori: silinince alt kategorileriyle kalkar, harcamalar seçilen kategoriye taşınır' t,
       not exists (select 1 from budgets b, category_tree(b.id) o where b.name = 'Nakit' and o.name in ('Market', 'Manav ve pazar'))
   and exists (select 1 from transactions t join categories c on c.id = t.category_id where c.name = 'Diğer' and t.amount = 300) ok;

-- ---- transfer ve ödemeler ----
select add_transaction(b.id, 'expense', 1500, current_date, a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Nakit Kartı' where b.name = 'Nakit';
create temp table bal_before as
  select a.name, account_balance(a.id) as bal from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit';
create temp table card_before as
  select coalesce(sum(t.remaining), 0) as debt from v_statement_totals t join card_statements s on s.id = t.statement_id
    join accounts a on a.id = s.card_account_id and a.name = 'Nakit Kartı' where s.status <> 'paid';
select pay_card(a.id, 1000, current_date, c.id)
  from accounts a join accounts c on c.budget_id = a.budget_id and c.name = 'Cüzdan' where a.name = 'Nakit Kartı';
select 'transfer: karta ödeme seçilen hesaptan düşer, kart borcu azalır' t,
       (select account_balance(a.id) from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit' where a.name = 'Cüzdan')
       = (select bal - 1000 from bal_before where name = 'Cüzdan')
   and (select coalesce(sum(t.remaining), 0) from v_statement_totals t join card_statements s on s.id = t.statement_id
          join accounts a on a.id = s.card_account_id and a.name = 'Nakit Kartı' where s.status <> 'paid')
       = (select debt - 1000 from card_before) ok;
select 'transfer: kart borcundan fazla ödeme reddedilir' t,
       raises(format('select pay_card(%L, 99999999, current_date, %L)', a.id, c.id)) ok
  from accounts a join accounts c on c.budget_id = a.budget_id and c.name = 'Cüzdan' where a.name = 'Nakit Kartı';
select pay_loan_installment(l.id, c.id) from loans l join accounts c on c.budget_id = l.budget_id and c.name = 'Cüzdan' where l.name = 'Taşıt';
select 'transfer: kredi taksiti seçilen hesaptan ödenir, kredinin hesabından düşmez' t,
       (select account_balance(a.id) from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit' where a.name = 'Cüzdan')
       = (select bal - 1000 - 15000 from bal_before where name = 'Cüzdan')
   and (select account_balance(a.id) from accounts a join budgets b on b.id = a.budget_id and b.name = 'Nakit' where a.name = 'Vadesiz')
       = (select bal from bal_before where name = 'Vadesiz')
   and exists (select 1 from recurring_occurrences o join loans l on l.recurring_item_id = o.item_id
                join accounts c on c.id = o.paid_from_account and c.name = 'Cüzdan' where l.name = 'Taşıt' and o.status = 'paid') ok;
select reset_occurrence(o.id) from recurring_occurrences o join loans l on l.recurring_item_id = o.item_id where l.name = 'Taşıt' and o.paid_from_account is not null;
select 'transfer: ödendi geri alınınca ödeme hesabı temizlenir' t,
       not exists (select 1 from recurring_occurrences o join loans l on l.recurring_item_id = o.item_id
                    where l.name = 'Taşıt' and o.paid_from_account is not null) ok;
select 'transfer: hedefler hesap, kart, kredi ve kişisel borçları içerir' t,
       (select count(distinct kind) = 4 from budgets b, transfer_targets(b.id) x where b.name = 'Nakit')
   and exists (select 1 from budgets b, transfer_targets(b.id) x where b.name = 'Nakit' and x.kind = 'debt' and x.name = 'Ayşe' and x.amount = 1000)
   and exists (select 1 from budgets b, transfer_targets(b.id) x where b.name = 'Nakit' and x.kind = 'loan' and x.name = 'Taşıt' and x.amount = 15000) ok;
select 'transfer: kaynak kredi kartı olamaz' t,
       raises(format('select pay_loan_installment(%L, %L)', l.id, a.id)) ok
  from loans l join accounts a on a.budget_id = l.budget_id and a.name = 'Nakit Kartı' where l.name = 'Taşıt';
drop table bal_before;
drop table card_before;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select 'add_card: yabancı bütçeye yazamaz' t,
       raises('select add_card(''10000000-0000-0000-0000-000000000001'', ''X'', 5)') ok;
reset role;

-- ---- sunucu push hatırlatmaları (yalnızca seçim; ağ çağrısı yok) ----
insert into notification_prefs (user_id, enabled, days_before, hour) values ('00000000-0000-0000-0000-000000000001', true, 1, 9);
insert into push_tokens (user_id, token, platform) values ('00000000-0000-0000-0000-000000000001', 'ExponentPushToken[test1]', 'ios');
select 'push: 13 Ara 09:30 İstanbul -> Maaş Kartı son ödeme yarın' t,
       exists (select 1 from pending_push_reminders('2026-12-13 06:30:00+00') p
                where p.title = 'Maaş Kartı · son ödeme yarın' and p.token = 'ExponentPushToken[test1]'
                  and p.body like 'Ekstre %₺. Ödedikten sonra%') ok;
select 'push: tercih saati değilse gönderim yok' t,
       not exists (select 1 from pending_push_reminders('2026-12-13 07:30:00+00')) ok;
insert into push_log (user_id, reminder_key)
select user_id, reminder_key from pending_push_reminders('2026-12-13 06:30:00+00');
select 'push: gönderilen hatırlatma tekrar gönderilmez' t,
       not exists (select 1 from pending_push_reminders('2026-12-13 06:30:00+00')) ok;
select 'push: son gün hatırlatması ayrı (14 Ara 09:05)' t,
       exists (select 1 from pending_push_reminders('2026-12-14 06:05:00+00') p where p.title = 'Maaş Kartı · son ödeme bugün') ok;
update notification_prefs set enabled = false;
select 'push: kapalıysa gönderim yok' t, not exists (select 1 from pending_push_reminders('2026-12-14 06:05:00+00')) ok;
select 'tr_money' t, tr_money(17705.4) = '17.705 ₺' and tr_money(950) = '950 ₺' ok;

-- ---- para birimi: döviz hesapları ve borçlar ----
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table liq_before as select l.balance from budgets b, liquidity(b.id) l where b.name = 'Nakit';
select add_account(b.id, 'bank', 'Dolar', 1000, p_currency => 'USD') from budgets b where b.name = 'Nakit';
select 'döviz: hesap kendi para biriminde, TL karşılığı kurla' t,
       exists (select 1 from budgets b, account_overview(b.id) o
                where b.name = 'Nakit' and o.name = 'Dolar' and o.currency = 'USD' and o.balance = 1000
                  and o.balance_base = round(1000 * (select price from market_rates where code = 'USD'), 2)) ok;
select 'döviz: likit bakiyeye TL karşılığıyla eklenir' t,
       (select l.balance from budgets b, liquidity(b.id) l where b.name = 'Nakit')
         = (select balance from liq_before) + round(1000 * (select price from market_rates where code = 'USD'), 2) ok;
select add_transaction(b.id, 'expense', 10, current_date, a.id)
  from budgets b join accounts a on a.budget_id = b.id and a.name = 'Dolar' where b.name = 'Nakit';
select 'döviz: harcama hesabın para biriminde, kategori için TL karşılığı saklanır' t,
       exists (select 1 from transactions t join accounts a on a.id = t.account_id and a.name = 'Dolar'
                where t.kind = 'expense' and t.amount = 10 and t.currency = 'USD'
                  and t.amount_base = round(10 * (select price from market_rates where code = 'USD'), 2))
   and (select account_balance(id) from accounts where name = 'Dolar') = 990 ok;
select 'döviz: farklı para birimine transferde alınan tutar zorunlu' t,
       raises(format('select add_transfer(%L, %L, 5000)', v.id, d.id)) ok
  from accounts v join accounts d on d.budget_id = v.budget_id and d.name = 'Dolar'
 where v.name = 'Vadesiz' and v.budget_id = (select id from budgets where name = 'Nakit');
create temp table vad_before as select account_balance(id) bal from accounts where name = 'Vadesiz' and budget_id = (select id from budgets where name = 'Nakit');
select add_transfer(v.id, d.id, 5000, current_date, 'Döviz alımı', 100)
  from accounts v join accounts d on d.budget_id = v.budget_id and d.name = 'Dolar'
 where v.name = 'Vadesiz' and v.budget_id = (select id from budgets where name = 'Nakit');
select 'döviz: TL → USD transferi iki hesaba kendi tutarıyla yansır' t,
       (select account_balance(id) from accounts where name = 'Dolar') = 1090
   and (select account_balance(id) from accounts where name = 'Vadesiz' and budget_id = (select id from budgets where name = 'Nakit'))
         = (select bal from vad_before) - 5000
   and exists (select 1 from transactions where description = 'Döviz alımı' and amount_base = 5000 and counter_amount = 100) ok;
select 'döviz: düzenli kalem ve kart ödemesi döviz hesabına bağlanamaz' t,
       raises(format('select add_recurring(%L, ''fixed_expense'', ''Kira'', 100, 5, p_account => %L)', b.id, d.id))
   and raises(format('select pay_card(%L, 100, current_date, %L)', k.id, d.id)) ok
  from budgets b join accounts d on d.budget_id = b.id and d.name = 'Dolar'
  join accounts k on k.budget_id = b.id and k.name = 'Nakit Kartı' where b.name = 'Nakit';
select 'döviz: desteklenmeyen para birimi reddedilir' t,
       raises(format('select add_account(%L, ''bank'', ''X'', 0, p_currency => ''XYZ'')', b.id)) ok from budgets b where b.name = 'Nakit';
select 'döviz: borcun hesabı aynı para biriminde olmalı' t,
       raises(format('select add_debt(%L, ''John'', ''borrowed'', 200, p_account => %L, p_currency => ''USD'')', b.id, v.id)) ok
  from budgets b join accounts v on v.budget_id = b.id and v.name = 'Vadesiz' where b.name = 'Nakit';
select add_debt(b.id, 'John', 'borrowed', 200, p_account => d.id, p_currency => 'USD')
  from budgets b join accounts d on d.budget_id = b.id and d.name = 'Dolar' where b.name = 'Nakit';
select 'döviz: USD borç hesaba USD girer, özet TL karşılığını verir' t,
       (select account_balance(id) from accounts where name = 'Dolar') = 1290
   and exists (select 1 from budgets b, debt_overview(b.id) o where b.name = 'Nakit' and o.person = 'John' and o.currency = 'USD'
                 and o.remaining = 200 and o.remaining_base = round(200 * (select price from market_rates where code = 'USD'), 2)) ok;
select update_account(add_account(b.id, 'cash', 'Kasa', 0), 'Kasa', p_currency => 'EUR') from budgets b where b.name = 'Nakit';
select 'döviz: hareketi olan hesabın para birimi değişmez, boş hesabınki değişir' t,
       raises(format('select update_account(%L, ''Dolar'', p_currency => ''EUR'')', d.id))
   and exists (select 1 from accounts where name = 'Kasa' and currency = 'EUR') ok
  from accounts d where d.name = 'Dolar';
select 'döviz: varsayılan hesap ana para biriminde kalır' t,
       (select currency from accounts where id = find_default_cash_account(b.id)) = 'TRY' ok from budgets b where b.name = 'Nakit';
-- döviz kredisi
select 'döviz kredi: başka dövizdeki hesaptan ödenemez' t,
       raises(format('select add_loan(%L, ''Euro kredi'', 10000, 500, 12, current_date + 10, p_account => %L, p_currency => ''EUR'')', b.id, d.id)) ok
  from budgets b join accounts d on d.budget_id = b.id and d.name = 'Dolar' where b.name = 'Nakit';
select add_loan(b.id, 'Dolar kredi', 10000, 500, 12, current_date + 10, p_account => d.id, p_currency => 'USD')
  from budgets b join accounts d on d.budget_id = b.id and d.name = 'Dolar' where b.name = 'Nakit';
select 'döviz kredi: taksitler projeksiyon için TL karşılığıyla, özet kur ve para birimiyle' t,
       (select o.expected_amount from recurring_occurrences o join loans l on l.recurring_item_id = o.item_id
         where l.name = 'Dolar kredi' order by o.due_date limit 1) = round(500 * (select price from market_rates where code = 'USD'), 2)
   and exists (select 1 from budgets b, loan_overview(b.id) o where b.name = 'Nakit' and o.name = 'Dolar kredi'
                 and o.currency = 'USD' and o.fx_rate = (select price from market_rates where code = 'USD'))
   and exists (select 1 from budgets b, transfer_targets(b.id) x where b.name = 'Nakit' and x.kind = 'loan' and x.name = 'Dolar kredi'
                 and x.amount = 500 and x.currency = 'USD') ok;
create temp table loan_before as
  select (select account_balance(id) from accounts where name = 'Dolar') usd,
         (select account_balance(id) from accounts where name = 'Vadesiz' and budget_id = (select id from budgets where name = 'Nakit')) tl;
select pay_loan_installment(l.id, d.id) from loans l join accounts d on d.budget_id = l.budget_id and d.name = 'Dolar' where l.name = 'Dolar kredi';
select pay_loan_installment(l.id, v.id) from loans l join accounts v on v.budget_id = l.budget_id and v.name = 'Vadesiz' where l.name = 'Dolar kredi';
select 'döviz kredi: dolar hesabından 500 USD, TL hesabından güncel karşılığı düşer' t,
       (select account_balance(id) from accounts where name = 'Dolar') = (select usd from loan_before) - 500
   and (select account_balance(id) from accounts where name = 'Vadesiz' and budget_id = (select id from budgets where name = 'Nakit'))
         = (select tl from loan_before) - round(500 * (select price from market_rates where code = 'USD'), 2) ok;
drop table loan_before;
-- abonelik ve fatura, karttan çekim günü
select add_recurring(b.id, 'variable_expense', 'Kart elektriği', 800, 20, p_account => k.id, p_charge_day => 3)
  from budgets b join accounts k on k.budget_id = b.id and k.name = 'Nakit Kartı' where b.name = 'Nakit';
select add_recurring(b.id, 'fixed_expense', 'Netflix', 230, 15, p_account => k.id, p_is_subscription => true)
  from budgets b join accounts k on k.budget_id = b.id and k.name = 'Nakit Kartı' where b.name = 'Nakit';
select 'fatura: karta bağlıysa tekrar çekim gününde oluşur ve ekstreye girer, son ödeme günü korunur' t,
       not exists (select 1 from recurring_occurrences o join recurring_items i on i.id = o.item_id
                    where i.name = 'Kart elektriği' and (extract(day from o.due_date) <> 3 or o.statement_id is null))
   and exists (select 1 from recurring_items where name = 'Kart elektriği' and day_of_month = 20 and charge_day = 3) ok;
select 'abonelik: listede abonelik ve kart bilgisiyle, faturada abonelik işaretlenemez' t,
       exists (select 1 from budgets b, recurring_overview(b.id) r where b.name = 'Nakit' and r.name = 'Netflix' and r.is_subscription and r.on_card)
   and raises(format('select add_recurring(%L, ''variable_expense'', ''Su'', 300, 10, p_is_subscription => true)', b.id)) ok
  from budgets b where b.name = 'Nakit';
select update_recurring(i.id, 'Kart elektriği', 800, 20, null, i.account_id, null, null, null, 7) from recurring_items i where i.name = 'Kart elektriği';
select 'fatura: çekim günü değişince planlı tekrarlar yeni güne taşınır' t,
       not exists (select 1 from recurring_occurrences o join recurring_items i on i.id = o.item_id
                    where i.name = 'Kart elektriği' and o.status = 'planned' and o.due_date >= current_date and extract(day from o.due_date) <> 7) ok;
drop table liq_before;
drop table vad_before;
reset role;
-- hesap ve üyelik
insert into auth.users values ('00000000-0000-0000-0000-000000000003');
insert into budget_members (budget_id, user_id, role) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'editor');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
insert into budgets (name, created_by) values ('Silinecek', '00000000-0000-0000-0000-000000000003');
select update_display_name('  Deniz  ');
select 'hesap: ad kaydedilir, abonelik yoksa ücretsiz, bütçe sayısı ortak bütçeyi de sayar' t,
       a.display_name = 'Deniz' and a.tier = 'free' and a.budget_count = 2 ok
  from my_account() a;
select 'hesap: üyelik istemciden yükseltilemez' t,
       raises('insert into subscriptions (user_id, tier) values (''00000000-0000-0000-0000-000000000003'', ''pro'')') ok;
select delete_my_account();
reset role;
select 'hesap silme: kendi bütçesi silinir, ortak bütçe ve diğer üyeler kalır' t,
       not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-000000000003')
   and not exists (select 1 from budgets where name = 'Silinecek')
   and exists (select 1 from budgets where id = '10000000-0000-0000-0000-000000000001')
   and not exists (select 1 from budget_members where user_id = '00000000-0000-0000-0000-000000000003') ok;
-- ortak bütçe: davet, roller, ayrılma
create temp table inv (code text);
grant all on inv to public;
insert into inv values (null);
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
update inv set code = (select c.code from create_budget_invite('10000000-0000-0000-0000-000000000001', 'viewer') c);
select 'davet: sahip okunaklı kod üretir ve açık davetlerde görür' t,
       (select code from inv) ~ '^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$'
   and exists (select 1 from inv, list_budget_invites('10000000-0000-0000-0000-000000000001') l where l.code = inv.code) ok;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select 'davet: sahip olmayan davet oluşturamaz, açık davetleri göremez' t,
       raises('select create_budget_invite(''10000000-0000-0000-0000-000000000001'')')
   and not exists (select 1 from list_budget_invites('10000000-0000-0000-0000-000000000001')) ok;
select 'davet önizleme: küçük harf ve boşlukla yazılan kod da bulunur' t,
       exists (select 1 from inv, invite_preview(lower(replace(inv.code, '-', ' '))) p
                where p.budget_name = 'Ev' and p.state = 'valid' and p.role = 'viewer') ok;
select accept_budget_invite((select code from inv));
select 'davet kabul: izleyen olarak katılır, bütçeyi görür ama yazamaz' t,
       exists (select 1 from my_budgets() where id = '10000000-0000-0000-0000-000000000001' and role = 'viewer')
   and (select count(*) from transactions where budget_id = '10000000-0000-0000-0000-000000000001') = 4
   and raises('insert into accounts (budget_id, kind, name) values (''10000000-0000-0000-0000-000000000001'', ''bank'', ''X'')') ok;
select 'davet tek kullanımlık; izleyen rolleri değiştiremez' t,
       raises(format('select accept_budget_invite(%L)', (select code from inv)))
   and raises('select set_member_role(''10000000-0000-0000-0000-000000000001'', ''00000000-0000-0000-0000-000000000002'', ''owner'')')
   and exists (select 1 from budget_members_overview('10000000-0000-0000-0000-000000000001') o where o.is_me and o.role = 'viewer') ok;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select set_member_role('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'editor');
select 'roller: sahip rolü değiştirir; son sahip kendini düşüremez ya da ayrılamaz' t,
       exists (select 1 from budget_members_overview('10000000-0000-0000-0000-000000000001') o
                where o.user_id = '00000000-0000-0000-0000-000000000002' and o.role = 'editor')
   and raises('select set_member_role(''10000000-0000-0000-0000-000000000001'', ''00000000-0000-0000-0000-000000000001'', ''editor'')')
   and raises('select remove_budget_member(''10000000-0000-0000-0000-000000000001'', ''00000000-0000-0000-0000-000000000001'')') ok;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select remove_budget_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
select 'ayrılma: üye kendi isteğiyle ayrılır ve bütçeyi artık görmez' t,
       not exists (select 1 from my_budgets() where id = '10000000-0000-0000-0000-000000000001')
   and (select count(*) from transactions where budget_id = '10000000-0000-0000-0000-000000000001') = 0 ok;
reset role;
drop table inv;
-- tek seferlik gelir
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table inc_before as select (budget_projection(b.id, 1)).income inc from budgets b where b.name = 'Nakit';
select add_transaction(b.id, 'income', 4000, current_date, v.id, c.id, 'İkramiye')
  from budgets b join accounts v on v.budget_id = b.id and v.name = 'Vadesiz'
  join categories c on c.budget_id = b.id and c.name = 'Diğer gelir' where b.name = 'Nakit';
select 'tek seferlik gelir: dönemin gelirine eklenir' t,
       (select (budget_projection(b.id, 1)).income from budgets b where b.name = 'Nakit') = (select inc from inc_before) + 4000 ok;
select 'tek seferlik gelir: karta yazılamaz, gider kategorisi seçilemez' t,
       raises(format('select add_transaction(%L, ''income'', 100, current_date, %L)', b.id, k.id))
   and raises(format('select add_transaction(%L, ''income'', 100, current_date, null, %L)', b.id, g.id))
   and raises(format('select add_transaction(%L, ''expense'', 100, current_date, null, %L)', b.id, i.id)) ok
  from budgets b
  join accounts k on k.budget_id = b.id and k.name = 'Nakit Kartı'
  join categories g on g.budget_id = b.id and g.kind = 'expense' and g.parent_id is null
  join categories i on i.budget_id = b.id and i.name = 'Diğer gelir'
 where b.name = 'Nakit' limit 1;
reset role;
drop table inc_before;
-- harcamanın üzerinden iade
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table rf (exp uuid);
grant all on rf to public;
insert into rf select add_transaction(b.id, 'expense', 2000, current_date, k.id, g.id, 'Ceket')
  from budgets b join accounts k on k.budget_id = b.id and k.name = 'Nakit Kartı'
  join categories g on g.budget_id = b.id and g.kind = 'expense' and g.parent_id is null
 where b.name = 'Nakit' limit 1;
select refund_transaction((select exp from rf), 600);
select 'iade: kısmi iade karta ve aynı kategoriye yazılır, aynı ekstreye girer' t,
       exists (select 1 from transactions r join transactions o on o.id = r.refund_of
                where o.id = (select exp from rf) and r.kind = 'refund' and r.amount = 600
                  and r.account_id = o.account_id and r.category_id = o.category_id
                  and r.statement_id = o.statement_id and r.description = 'İade: Ceket')
   and refundable_amount((select exp from rf)) = 1400 ok;
select 'iade: kalandan fazlası reddedilir' t, raises(format('select refund_transaction(%L, 1500)', (select exp from rf))) ok;
select refund_transaction((select exp from rf));
select 'iade: tamamen iade kalanı kapatır, yenisi reddedilir' t,
       exists (select 1 from transactions r where r.refund_of = (select exp from rf) and r.amount = 1400)
   and refundable_amount((select exp from rf)) = 0
   and raises(format('select refund_transaction(%L)', (select exp from rf))) ok;
select 'iade: düzenlenen iade kalanı aşamaz; iadesi olan harcama iade toplamının altına inemez' t,
       raises(format('select update_transaction(%L, ''refund'', 700, current_date, %L, %L)', r.id, r.account_id, r.category_id))
   and raises(format('select update_transaction(%L, ''expense'', 1000, current_date, %L, %L)', o.id, o.account_id, o.category_id)) ok
  from transactions r join transactions o on o.id = r.refund_of
 where o.id = (select exp from rf) and r.amount = 600;
select 'iade: harcama silinince iadeleri de silinir; gelir iade edilemez' t,
       (select count(*) from transactions where refund_of = (select exp from rf)) = 2
   and raises(format('select refund_transaction(%L)', (select t.id from transactions t where t.kind = 'income' limit 1))) ok;
delete from transactions where id = (select exp from rf);
select 'iade: harcama silinince bağlı iadeler de silinir' t,
       not exists (select 1 from transactions where refund_of = (select exp from rf)) ok;
reset role;
drop table rf;
-- kayıt saati isteğin başlığından
select set_config('request.headers', '{"x-entry-time":"14:30"}', false);
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select add_debt(b.id, 'Saat testi', 'lent', 150, current_date, null, v.id)
  from budgets b join accounts v on v.budget_id = b.id and v.name = 'Vadesiz' where b.name = 'Nakit';
select add_debt_payment(d.id, 50) from personal_debts d where d.person = 'Saat testi';
select pay_card(k.id, 10, current_date, v.id) from budgets b join accounts k on k.budget_id = b.id and k.name = 'Nakit Kartı'
  join accounts v on v.budget_id = b.id and v.name = 'Vadesiz' where b.name = 'Nakit';
select 'saat: başlıktaki saat borca, borç ödemesine ve kart ödemesi hareketine yazılır' t,
       exists (select 1 from personal_debts where person = 'Saat testi' and issued_time = '14:30')
   and exists (select 1 from debt_payments p join personal_debts d on d.id = p.debt_id where d.person = 'Saat testi' and p.paid_time = '14:30')
   and exists (select 1 from transactions where kind = 'card_payment' and amount = 10 and occurred_time = '14:30') ok;
reset role;
select set_config('request.headers', '{"x-entry-time":"99:99"}', false);
select 'saat: geçersiz başlık yok sayılır' t, entry_time_from_request() is null ok;
select set_config('request.headers', '', false);
-- yapay zekâ hızlı giriş: Pro, kota, bağlam ve kategori önerisi
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select 'ai: Pro olmayan kullanamaz, öneri boş döner' t,
       error_of(format('select ai_quick_entry_context(%L)', b.id)) = 'pro_required'
   and suggest_category(b.id, 'Migros') is null ok
  from budgets b where b.name = 'Nakit';
reset role;
insert into subscriptions (user_id, tier, status) values ('00000000-0000-0000-0000-000000000001', 'pro', 'active');
set role authenticated;
select add_transaction(b.id, 'expense', 420, current_date, null, c.id, 'Migros Jet')
  from budgets b join categories c on c.budget_id = b.id and c.kind = 'expense' and c.parent_id is null and c.deleted_at is null
 where b.name = 'Nakit' order by c.sort_order limit 1;
select 'ai: bağlam hesapları, kategorileri ve geçmiş örnekleri döner; kota düşer' t,
       json_array_length(x -> 'accounts') > 0 and json_array_length(x -> 'categories') > 0
   and exists (select 1 from json_array_elements(x -> 'examples') e where e ->> 'text' = 'Migros Jet')
   and (x ->> 'remaining')::int = ai_monthly_limit() - 1 ok
  from budgets b, ai_quick_entry_context(b.id) x where b.name = 'Nakit';
select 'ai: geçmişe göre kategori önerir (büyük/küçük harf duyarsız, tam eşleşme önce)' t,
       suggest_category(b.id, 'migros jet') = (select t.category_id from transactions t where t.description = 'Migros Jet') ok
  from budgets b where b.name = 'Nakit';
reset role;
update ai_usage set calls = ai_monthly_limit() where user_id = '00000000-0000-0000-0000-000000000001';
set role authenticated;
select 'ai: aylık kota dolunca durur' t, error_of(format('select ai_quick_entry_context(%L)', b.id)) = 'ai_quota_exceeded' ok
  from budgets b where b.name = 'Nakit';
reset role;
-- işlemler ekranı: filtreli liste ve özet
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select add_category(b.id, 'expense', 'Rapor Ana', null, true) from budgets b where b.name = 'Nakit';
select add_category(b.id, 'expense', 'Rapor Alt', (select id from categories where name = 'Rapor Ana'), true) from budgets b where b.name = 'Nakit';
select add_transaction(b.id, 'expense', 300, current_date, null, (select id from categories where name = 'Rapor Alt'), 'Rapor kırtasiye')
  from budgets b where b.name = 'Nakit';
select add_transaction(b.id, 'expense', 200, current_date, null, (select id from categories where name = 'Rapor Ana'), 'Rapor ana gider')
  from budgets b where b.name = 'Nakit';
select 'işlemler: liste sayısı özetle aynı, sayfalama çalışır' t,
       (select count(*) from transaction_list(b.id, p_limit => 200)) = (transaction_summary(b.id) ->> 'count')::int
   and (select count(*) from transaction_list(b.id, p_limit => 2)) = 2
   and (select count(*) from transaction_list(b.id, p_limit => 200, p_offset => 1)) = (transaction_summary(b.id) ->> 'count')::int - 1 ok
  from budgets b where b.name = 'Nakit';
select 'işlemler: ana kategori alt kategorileri de kapsar, özet ana kategoride toplar' t,
       (select count(*) from transaction_list(b.id, p_categories => array[(select id from categories where name = 'Rapor Ana')])) = 2
   and (transaction_summary(b.id, p_categories => array[(select id from categories where name = 'Rapor Ana')]) ->> 'expense')::numeric = 500
   and exists (select 1 from json_array_elements(transaction_summary(b.id) -> 'by_category') x
                where x ->> 'name' = 'Rapor Ana' and (x ->> 'amount')::numeric = 500)
   and (select category from transaction_list(b.id, p_search => 'kırtasiye')) = 'Rapor Ana › Rapor Alt' ok
  from budgets b where b.name = 'Nakit';
select 'işlemler: tür, tutar ve hesap filtresi; transfer iki hesapta da görünür, gidere katılmaz' t,
       not exists (select 1 from transaction_list(b.id, p_kinds => array['income'], p_limit => 200) where kind <> 'income')
   and not exists (select 1 from transaction_list(b.id, p_min => 250, p_max => 350, p_limit => 200) where amount_base not between 250 and 350)
   and (select count(*) from transaction_list(b.id, p_kinds => array['transfer'], p_limit => 200))
       = (select count(*) from transactions t where t.budget_id = b.id and t.kind = 'transfer' and t.deleted_at is null)
   and coalesce((transaction_summary(b.id, p_kinds => array['transfer']) ->> 'expense')::numeric, 0) = 0
   and not exists (select 1 from transaction_list(b.id, p_accounts => array[v.id], p_limit => 200) x
                    where x.account_id <> v.id and x.kind <> 'transfer' and x.kind <> 'card_payment') ok
  from budgets b join accounts v on v.budget_id = b.id and v.name = 'Vadesiz' where b.name = 'Nakit';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select 'işlemler: üye olmayan göremez' t,
       not exists (select 1 from budgets b, transaction_list(b.id) where b.name = 'Nakit')
   and (select (transaction_summary(b.id) ->> 'count')::int from budgets b where b.name = 'Nakit') is null ok;
reset role;
-- işlemler: zaman serisi ve hesaba göre gider
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select 'işlemler: zaman serisi boş günleri de döner, toplamı özetle aynı' t,
       (select count(*) from transaction_trend(b.id, current_date - 6, current_date, 'day')) = 7
   and (select sum(expense) from transaction_trend(b.id, current_date - 6, current_date, 'day'))
       = (transaction_summary(b.id, current_date - 6, current_date) ->> 'expense')::numeric
   and (select count(*) from transaction_trend(b.id, '2026-01-01', '2026-12-31', 'month')) = 12 ok
  from budgets b where b.name = 'Nakit';
select 'işlemler: hesaba göre gider toplamı gidere eşit' t,
       (select sum((x ->> 'amount')::numeric) from json_array_elements(transaction_summary(b.id) -> 'by_account') x)
       = (transaction_summary(b.id) ->> 'expense')::numeric ok
  from budgets b where b.name = 'Nakit';
reset role;
-- işlemler: kayıtlı filtreler (Pro)
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select save_transaction_filter(b.id, 'Market', '{"kat":"x","donem":"month"}') from budgets b where b.name = 'Nakit';
select save_transaction_filter(b.id, ' Market ', '{"donem":"year"}') from budgets b where b.name = 'Nakit';
select 'kayıtlı filtre: aynı ad üzerine yazar, sahibi görür' t,
       (select count(*) from saved_filters where name = 'Market') = 1
   and (select query ->> 'donem' from saved_filters where name = 'Market') = 'year' ok;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select 'kayıtlı filtre: başkası göremez' t, not exists (select 1 from saved_filters) ok;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
reset role;
update subscriptions set status = 'canceled' where user_id = '00000000-0000-0000-0000-000000000001';
set role authenticated;
select 'kayıtlı filtre: Pro olmayan kaydedemez' t,
       error_of(format('select save_transaction_filter(%L, %L, %L)', b.id, 'X', '{}')) = 'pro_required' ok
  from budgets b where b.name = 'Nakit';
reset role;
update subscriptions set status = 'active' where user_id = '00000000-0000-0000-0000-000000000001';
set role authenticated;
delete from saved_filters where name = 'Market';
select 'kayıtlı filtre: sahibi silebilir' t, not exists (select 1 from saved_filters where name = 'Market') ok;
reset role;
-- kur alarmları (Pro)
insert into market_rates (code, name, kind, unit, price, source, rate_date) values ('TSTX', 'Test kuru', 'fx', 'TSTX', 9, 'test', current_date);
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select save_rate_alert('TSTX', 'above', 10);
select save_rate_alert('TSTX', 'below', 8.5);
select 'kur alarmı: sağlanmış koşulla kurulmaz' t,
       error_of($$select save_rate_alert('TSTX', 'above', 8)$$) = 'rate_alert_already_above'
   and error_of($$select save_rate_alert('TSTX', 'below', 9.5)$$) = 'rate_alert_already_below'
   and (select count(*) from rate_alerts where code = 'TSTX') = 2 ok;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select 'kur alarmı: başkası göremez' t, not exists (select 1 from rate_alerts where code = 'TSTX') ok;
reset role;
update market_rates set price = 10.25 where code = 'TSTX';
select check_rate_alerts();
select 'kur alarmı: eşik geçince yalnızca o alarm tetiklenir, ikinci kontrolde tekrar tetiklenmez' t,
       check_rate_alerts() = 0
   and (select triggered_price from rate_alerts where code = 'TSTX' and direction = 'above') = 10.25
   and (select triggered_at from rate_alerts where code = 'TSTX' and direction = 'below') is null
   and not exists (select 1 from rate_alerts a join market_rates m on m.code = a.code
                    where a.code = 'TSTX' and a.triggered_at is null
                      and ((a.direction = 'above' and m.price >= a.target) or (a.direction = 'below' and m.price <= a.target))) ok;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select save_rate_alert('TSTX', 'above', 11, (select id from rate_alerts where code = 'TSTX' and direction = 'above'));
select 'kur alarmı: düzenleyince yeniden kurulur' t,
       (select triggered_at is null and target = 11 and created_price = 10.25 from rate_alerts where code = 'TSTX' and direction = 'above') ok;
reset role;
update subscriptions set status = 'canceled' where user_id = '00000000-0000-0000-0000-000000000001';
update market_rates set price = 12 where code = 'TSTX';
select check_rate_alerts();
select 'kur alarmı: Pro bitince tetiklenmez' t,
       true
   and (select triggered_at is null from rate_alerts where code = 'TSTX' and direction = 'above') ok;
set role authenticated;
select 'kur alarmı: Pro olmayan kuramaz' t, error_of($$select save_rate_alert('TSTX', 'above', 20)$$) = 'pro_required' ok;
reset role;
update subscriptions set status = 'active' where user_id = '00000000-0000-0000-0000-000000000001';
-- ortak kart limiti: iki yeni kart tek limite bağlanır, tutar iki kartta birlikte değişir, silinince grup kalkar
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select add_card('10000000-0000-0000-0000-000000000001', 'Limit A', 12, null, 50000);
select add_card('10000000-0000-0000-0000-000000000001', 'Limit B', 20);
select share_card_limit((select id from accounts where name = 'Limit B'), (select id from accounts where name = 'Limit A'));
select 'ortak limit: boş limitli kart diğerinin limitini alır' t,
       count(*) = 2 and count(distinct c.limit_group) = 1 and bool_and(c.credit_limit = 50000) ok
  from credit_cards c join accounts a on a.id = c.account_id where a.name in ('Limit A', 'Limit B') and c.limit_group is not null;
select update_card((select id from accounts where name = 'Limit B'), 'Limit B', 20, null, 60000);
select 'ortak limit: bir kartta değişen tutar diğerine de yazılır' t, bool_and(c.credit_limit = 60000) ok
  from credit_cards c join accounts a on a.id = c.account_id where a.name in ('Limit A', 'Limit B');
select 'kart borcu: harcaması olmayan kart 0' t,
       (select debt from card_debts('10000000-0000-0000-0000-000000000001') d join accounts a on a.id = d.card_id where a.name = 'Limit A') = 0 ok;
create temp table _nw as select amount from net_worth_parts('10000000-0000-0000-0000-000000000001') where part = 'cards';
select set_card_balance((select id from accounts where name = 'Limit A'), null, null, 1500);
select 'net varlık: açık ekstreye girilen devreden borç kart borcuna sayılır' t,
       n.amount = w.amount - 1500 and -n.amount = (select sum(d.debt) from card_debts('10000000-0000-0000-0000-000000000001') d) ok
  from net_worth_parts('10000000-0000-0000-0000-000000000001') n, _nw w where n.part = 'cards';
delete from accounts where name = 'Limit B';
select 'ortak limit: tek kart kalınca grup kalkar, limit kalır' t, c.limit_group is null and c.credit_limit = 60000 ok
  from credit_cards c join accounts a on a.id = c.account_id where a.name = 'Limit A';
reset role;
-- karta girilen borcun içindeki taksitler: toplam değişmez, taksitler aylara dağılır
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table _d as select add_card('10000000-0000-0000-0000-000000000001', 'Borçlu', 12) card;
select set_card_balance((select card from _d), null, null, 10000);
create temp table _p as select add_installment_plan('10000000-0000-0000-0000-000000000001', (select card from _d), 'Eski', current_date, 6, null, 1000,
  p_in_card_debt => true, p_current_seq => 3) id;
select 'borçtaki taksit: toplam borç değişmez, 4 taksit ayrılır' t,
       debt = 10000 and installment_debt = 4000 and entered_debt = 10000 and included_installments = 4000 and entered_on = current_date ok
  from card_debts('10000000-0000-0000-0000-000000000001') where card_id = (select card from _d);
select 'borçtaki taksit: açık ekstre 6000 + 1000, geçmiş ekstreye borç yazılmaz' t,
       (select total from v_statement_totals where card_account_id = (select card from _d) and statement_date >= current_date order by statement_date limit 1) = 7000
   and not exists (select 1 from v_statement_totals where card_account_id = (select card from _d) and statement_date < current_date and remaining > 0) ok;
select 'borçtaki taksit: 2/6 ödenmiş, kalan 4000' t, paid_count = 2 and remaining_amount = 4000 and per_installment = 1000 and in_card_debt ok
  from installment_overview('10000000-0000-0000-0000-000000000001') where id = (select id from _p);
select update_installment_plan((select id from _p), (select card from _d), 'Eski', (select purchase_date from installment_plans where id = (select id from _p)), 6, null, 1000);
select 'borçtaki taksit: eski istemciyle düzenlemede işaret korunur' t, debt = 10000 and included_installments = 4000 ok
  from card_debts('10000000-0000-0000-0000-000000000001') where card_id = (select card from _d);
select update_installment_plan((select id from _p), (select card from _d), 'Eski', (select purchase_date from installment_plans where id = (select id from _p)), 6, null, 1000, 0, false);
select 'borçtaki taksit: işaret kalkınca borca eklenir' t, debt = 14000 and included_installments = 0 ok
  from card_debts('10000000-0000-0000-0000-000000000001') where card_id = (select card from _d);
select update_installment_plan((select id from _p), (select card from _d), 'Eski', (select purchase_date from installment_plans where id = (select id from _p)), 6, null, 3000, 0, true);
select 'borçtaki taksit: girilen borcu aşarsa devreden eksiye düşmez' t, debt = 12000 and included_installments = 12000 ok
  from card_debts('10000000-0000-0000-0000-000000000001') where card_id = (select card from _d);
delete from installment_plans where id = (select id from _p);
select add_installment_plan('10000000-0000-0000-0000-000000000001', (select card from _d), 'Yeni', current_date, 3, 900);
select 'yeni taksit: borca eklenir, girilen tutar durur' t, debt = 10900 and entered_debt = 10000 and included_installments = 0 ok
  from card_debts('10000000-0000-0000-0000-000000000001') where card_id = (select card from _d);
delete from accounts where id = (select card from _d);
reset role;

-- borç taksitten sonra girilirse: devam eden taksit yine borcun içinde kalır
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table _d2 as select add_card('10000000-0000-0000-0000-000000000001', 'Sonradan', 12) card;
select add_installment_plan('10000000-0000-0000-0000-000000000001', (select card from _d2), 'Eski', current_date, 6, null, 1000,
  p_in_card_debt => true, p_current_seq => 6);
select 'önce taksit: borç girilmemişse kalan taksit borçtur' t, debt = 1000 ok
  from card_debts('10000000-0000-0000-0000-000000000001') where card_id = (select card from _d2);
select set_card_balance((select card from _d2), null, null, 5000);
select 'önce taksit: sonradan girilen toplam borcun içinde kalır' t, debt = 5000 and installment_debt = 1000 ok
  from card_debts('10000000-0000-0000-0000-000000000001') where card_id = (select card from _d2);
delete from accounts where id = (select card from _d2);
reset role;
-- işlemler: gerçekleşen düzenli kayıtlar (p_recurring); hesap verilmemişse varsayılan nakit hesabı
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table _r as select b.id budget, add_recurring(b.id, 'income', 'Rapor maaşı', 5000, extract(day from current_date)::int) inc,
  add_recurring(b.id, 'fixed_expense', 'Rapor kirası', 2000, extract(day from current_date)::int) rent from budgets b where b.name = 'Nakit';
create temp table _b as select transaction_summary(budget) old, transaction_summary(budget, p_recurring => true) new from _r;
select set_occurrence_amount((select o.id from recurring_occurrences o where o.item_id = i order by o.due_date limit 1), a, true)
  from _r, lateral (values (inc, 5100), (rent, 2000)) v(i, a);
select 'işlemler: geldi / ödendi işaretlenince özete girer, eski istemcide girmez' t,
       (s ->> 'income')::numeric = (new ->> 'income')::numeric + 5100 and (s ->> 'expense')::numeric = (new ->> 'expense')::numeric + 2000
   and (s ->> 'count')::int = (new ->> 'count')::int + 2 and transaction_summary(budget)::text = old::text ok
  from _r, _b, lateral (select transaction_summary(budget, p_recurring => true) s) x;
select 'işlemler: düzenli satır adı, türü, hesabı ve tutarıyla listede; arama ve tür filtresi çalışır' t,
       (select count(*) = 1 and bool_and(kind = 'income' and amount_base = 5100 and recurring_kind = 'income' and account is not null and occurrence_id = id)
          from transaction_list(budget, p_search => 'rapor maaşı', p_recurring => true))
   and not exists (select 1 from transaction_list(budget, p_kinds => array['income'], p_search => 'rapor kirası', p_recurring => true))
   and (select count(*) from transaction_list(budget, p_limit => 1000, p_recurring => true)) = (transaction_summary(budget, p_recurring => true) ->> 'count')::int ok
  from _r;
select 'işlemler: grafik ve hesap kırılımı düzenli kayıtlarla özete eşit' t,
       (select sum(income) from transaction_trend(budget, current_date, current_date + 40, 'day', p_recurring => true))
         = (transaction_summary(budget, current_date, current_date + 40, p_recurring => true) ->> 'income')::numeric
   and (select sum((x ->> 'amount')::numeric) from json_array_elements(transaction_summary(budget, p_recurring => true) -> 'by_account') x)
         = (transaction_summary(budget, p_recurring => true) ->> 'expense')::numeric ok
  from _r;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
select 'işlemler: üye olmayan düzenli kayıtları da göremez' t, not exists (select 1 from transaction_list(budget, p_recurring => true)) ok from _r;
reset role;
delete from recurring_items where id in (select inc from _r union select rent from _r);
-- projeksiyon: kredi eklenirken ödenmiş sayılan taksit, vadesinin döneminde yükte kalır
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select 'projeksiyon: ödenmiş sayılan kredi taksitleri dönem yükünde, satırlarla toplam aynı' t,
       (select count(*) = 3 and bool_and(amount = 15000) from projection_loans_paid(b.id, current_date - 100, current_date - 1) where name = 'Taşıt')
   and not exists (select 1 from projection_loans_paid(b.id, current_date + 7, current_date + 300))
   and (select fixed from budget_projection(b.id, 1)) = (select coalesce(sum(amount), 0) from budget_projection_items(b.id, 1) where part = 'fixed') ok
  from budgets b where b.name = 'Nakit';
reset role;
-- dövizli abonelik: TL karşılığı güncel kurla, karttaki geçmiş çekim sabit, ödenen döviz tutarı saklanır
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table _fx as select b.id budget, (select price from market_rates where code = 'USD') usd, k.id card, d.id dolar,
  add_recurring(b.id, 'fixed_expense', 'Claude kart', 20, 1, current_date - 70, null, k.id, p_is_subscription => true, p_currency => 'usd') sub,
  add_recurring(b.id, 'fixed_expense', 'Claude dolar', 20, extract(day from current_date)::int, current_date, null, d.id, p_is_subscription => true, p_currency => 'USD') sub2
  from budgets b join accounts k on k.budget_id = b.id and k.name = 'Nakit Kartı' join accounts d on d.budget_id = b.id and d.name = 'Dolar' where b.name = 'Nakit';
select 'dövizli abonelik: tutar USD, tekrarlar ve sıradaki ödeme TL karşılığıyla' t,
       (select bool_and(expected_amount = round(20 * usd, 2)) and count(*) > 12 from recurring_occurrences where item_id = sub)
   and exists (select 1 from recurring_overview(budget) r where r.id = sub and r.currency = 'USD' and r.amount = 20 and r.next_amount = round(20 * usd, 2))
   and exists (select 1 from occurrence_overview(budget) r where r.item_id = sub and r.currency = 'USD' and r.original_amount = 20) ok from _fx;
select 'dövizli abonelik: gelir ve faturada döviz, desteklenmeyen para birimi reddedilir' t,
       raises(format('select add_recurring(%L, ''variable_expense'', ''X'', 20, 1, p_currency => ''USD'')', budget))
   and raises(format('select add_recurring(%L, ''fixed_expense'', ''X'', 20, 1, p_currency => ''XXX'')', budget)) ok from _fx;
create temp table _fxb as select account_balance(dolar) bal from _fx;
select set_occurrence_amount((select id from recurring_occurrences where item_id = sub2 order by due_date limit 1), 1100, true) from _fx;
select update_recurring(sub2, 'Claude dolar', 25, extract(day from current_date)::int, p_account => dolar, p_is_subscription => true) from _fx;
select 'dövizli abonelik: dolar hesabından 20 USD düşer; zam ve para birimi göndermeyen eski sürüm geçmişi bozmaz' t,
       account_balance(dolar) = bal - 20 and (select currency = 'USD' and amount = 25 from recurring_items where id = sub2)
   and (select expected_amount = round(25 * usd, 2) from recurring_occurrences where item_id = sub2 order by due_date desc limit 1) ok from _fx, _fxb;
select 'dövizli abonelik: ödeme işaretlenirken yazılan TL karşılığı gerçekleşen tutar olur' t,
       (select status = 'paid' and actual_amount = 1100 and actual_fx = 20 from recurring_occurrences where item_id = sub2 order by due_date limit 1)
   and exists (select 1 from transaction_list(budget, p_search => 'Claude dolar', p_recurring => true) where amount_base = 1100 and amount = 20 and currency = 'USD') ok from _fx;
reset role;
update market_rates set price = price * 2 where code = 'USD';
select refresh_fx_occurrences();
select refresh_item_estimates(sub) from _fx;
select 'dövizli abonelik: kur değişince gelecek güncellenir, karttan çekilmiş olan sabit kalır' t,
       (select bool_and(expected_amount = round(20 * usd, 2)) and count(*) >= 2 from recurring_occurrences where item_id = sub and due_date < current_date)
   and (select bool_and(expected_amount = round(20 * usd * 2, 2)) from recurring_occurrences where item_id = sub and due_date >= current_date) ok from _fx;
update market_rates set price = price / 2 where code = 'USD';
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select update_recurring(sub, 'Claude kart', 900, 1, p_account => card, p_is_subscription => true, p_currency => 'TRY') from _fx;
select 'dövizli abonelik: TL''ye çevrilince gelecek tekrarlar TL tutarla' t,
       (select bool_and(expected_amount = 900) from recurring_occurrences where item_id = sub and due_date >= current_date) ok from _fx;
select 'projeksiyon kalemi: abonelik ve kredi türü işaretli, diğer sabit gider işaretsiz' t,
       exists (select 1 from budget_projection_items(budget, 3) where title = 'Claude kart' and detail ->> 'group' = 'subscription')
   and not exists (select 1 from budgets b, budget_projection_items(b.id, 3) i where b.name in ('Nakit', 'Yeni') and i.part = 'fixed'
                    and (i.detail ->> 'group') is distinct from
                        (case when exists (select 1 from loans l join recurring_items r on r.id = l.recurring_item_id where l.budget_id = b.id and r.name = i.title) then 'loan'
                              when exists (select 1 from recurring_items r where r.budget_id = b.id and r.name = i.title and r.is_subscription) then 'subscription' end)) ok from _fx;
delete from recurring_items where id in (select sub from _fx union select sub2 from _fx);

-- ---------------------------------------------------------------- transfer ve kart ödemesini düzenleme / silme
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table _tr as select add_budget_tr.id budget,
  (select id from accounts where budget_id = add_budget_tr.id and name = 'Nakit Kartı') card, d.id dolar,
  add_account(add_budget_tr.id, 'bank', 'Kaynak A', 1000) a, add_account(add_budget_tr.id, 'bank', 'Kaynak B', 1000) b
  from (select id from budgets where name = 'Nakit') add_budget_tr join accounts d on d.budget_id = add_budget_tr.id and d.name = 'Dolar';
create temp table _tx as select add_transfer(a, b, 100, current_date, 'ilk') t from _tr;
select update_transfer(t, 250, current_date - 1, b, a, null, 'düzeltildi', '10:15') from _tx, _tr;
select 'transfer düzenleme: hesaplar, tutar, gün ve not değişir; bakiyeler izler' t,
       account_balance(a) = 1250 and account_balance(b) = 750
   and (select occurred_on = current_date - 1 and occurred_time = '10:15' and description = 'düzeltildi' and amount_base = 250 from transactions where id = t) ok from _tr, _tx;
select 'transfer düzenleme: aynı hesap, sıfır tutar ve karşı tutarsız döviz reddedilir' t,
       raises(format('select update_transfer(%L, 10, current_date, %L, %L)', t, a, a))
   and raises(format('select update_transfer(%L, 0, current_date, %L, %L)', t, a, b))
   and raises(format('select update_transfer(%L, 10, current_date, %L, %L)', t, a, dolar)) ok from _tr, _tx;
select delete_transfer(t) from _tx;
select 'transfer silme: iki bakiye de eski haline döner' t, account_balance(a) = 1000 and account_balance(b) = 1000 ok from _tr;
create temp table _cp as select add_transaction(budget, 'expense', 600, current_date, card, null, 'silme testi') e from _tr;
create temp table _cs as select statement_id s, (select remaining from v_statement_totals v where v.statement_id = x.statement_id) r0 from transactions x where id = (select e from _cp);
create temp table _cpp as select pay_statement(s, null, current_date, a) p from _cs, _tr;
select 'kart ödemesi düzenleme: azalınca ekstre kısmen ödenmiş olur, borcu aşan tutar reddedilir' t,
       (select status = 'paid' from card_statements where id = s)
   and raises(format('select update_transfer(%L, %s, current_date, %L)', p, r0 + 1, a)) ok from _cs, _cpp, _tr;
select update_transfer(p, r0 - 100, current_date, b) from _cs, _cpp, _tr;
select 'kart ödemesi düzenleme: kalan ve ödeyen hesap güncellenir' t,
       (select status = 'partially_paid' from card_statements where id = s)
   and (select remaining = 100 from v_statement_totals where statement_id = s)
   and account_balance(a) = 1000 and account_balance(b) = 1000 - (r0 - 100) ok from _cs, _cpp, _tr;
select delete_transfer(p) from _cpp;
select 'kart ödemesi silme: ekstre önceki ödemesiyle kalır, para hesaba döner' t,
       (select status = 'partially_paid' from card_statements where id = s)
   and (select remaining = r0 from v_statement_totals where statement_id = s) and account_balance(b) = 1000 ok from _cs, _cpp, _tr;
select delete_transfer(x.id) from _cs, transactions x where x.statement_id = s and x.kind = 'card_payment';
select 'kart ödemesi silme: son ödeme de silinince ekstre açık olur' t, (select status = 'open' from card_statements where id = s) ok from _cs;
create temp table _ep as select pay_statement(s, null, current_date, a) p from _cs, _tr;
create temp table _ee as select add_transaction(budget, 'expense', 220, current_date, card, null, 'ödeme sonrası') e from _tr;
select 'erken ödenen ekstreye harcama eklenince kısmen ödenmiş olur' t,
       (select status = 'partially_paid' from card_statements where id = s) and (select remaining = 220 from v_statement_totals where statement_id = s) ok from _cs, _tr;
delete from transactions where id = (select e from _ee);
select 'erken ödenen ekstre: harcama silinince yeniden ödenmiş olur' t, (select status = 'paid' from card_statements where id = s) ok from _cs;
select delete_transfer(p) from _ep;
select 'delete_transfer harcamayı silmez' t, raises(format('select delete_transfer(%L)', e)) ok from _cp;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select 'başkası transferi silemez' t, raises(format('select delete_transfer(%L)', e)) ok from _cp;

-- ---------------------------------------------------------------- hesap sırası, istatistik dışı, arşiv
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
create temp table _ar as select create_budget('Arşiv', 1) b;
create temp table _aa as select b, add_account(b, 'bank', 'İlk', 1000) x, add_account(b, 'bank', 'İkinci', 500) y, add_card(b, 'Arşiv Kart', 10) k from _ar;
create temp table _ax as select find_default_cash_account(b) d, account_balance(x) bx, account_balance(y) by1 from _aa;
select reorder_accounts(b, array[y, x]) from _aa;
select 'hesap sırası: liste yeni sırada, varsayılan hesap ve bakiyeler aynı' t,
       (select array_position(array_agg(o.id), y) < array_position(array_agg(o.id), x) from account_overview(b) o)
   and find_default_cash_account(b) = d and account_balance(x) = bx and account_balance(y) = by1 ok from _aa, _ax;
create temp table _as as select add_transaction(b, 'expense', 100, current_date, y, null, 'dışı') e, add_transaction(b, 'expense', 40, current_date, k, null, 'kartta') ke from _aa;
create temp table _al as select (select balance from liquidity(b)) l, (select -amount from net_worth_parts(b) where part = 'cards') c,
       (transaction_summary(b) ->> 'expense')::numeric s, (select sum(card_debt) from budget_projection(b, 3)) p from _aa;
select set_account_excluded(y, true), set_account_excluded(k, true) from _aa;
select 'istatistik dışı: toplam bakiye, net varlık, gider toplamı ve kart yükünden çıkar' t,
       (select balance from liquidity(b)) = l - account_balance(y) and c = 40 and (select amount from net_worth_parts(b) where part = 'cards') = 0
   and s = 140 and (transaction_summary(b) ->> 'expense')::numeric = 0 and (transaction_summary(b) ->> 'count')::int = 2
   and p = 40 and (select sum(card_debt) from budget_projection(b, 3)) = 0
   and not exists (select 1 from budget_projection_items(b, 3) where part = 'card_debt')
   and not exists (select 1 from cash_flow(b) where kind = 'card_due') ok from _aa, _al;
select 'istatistik dışı: hesap süzgecinde kendi toplamı görünür, listede ve ekstrelerde kalır' t,
       (transaction_summary(b, p_accounts => array[y]) ->> 'expense')::numeric = 100
   and (select sum(expense) from transaction_trend(b, current_date, current_date, 'day', p_accounts => array[y])) = 100
   and exists (select 1 from account_overview(b) where id = y) and exists (select 1 from upcoming_payments(b, current_date, 90) where kind = 'card_due') ok from _aa;
select set_account_excluded(y, false), set_account_excluded(k, false) from _aa;
select 'istatistik dışı kapatılınca toplamlar geri gelir' t, (select balance from liquidity(b)) = l and (transaction_summary(b) ->> 'expense')::numeric = s ok from _aa, _al;
select 'borcu olan kart arşivlenemez' t, raises(format('select set_account_archived(%L, true)', k)) ok from _aa;
delete from transactions where id = (select ke from _as);
select set_account_archived(k, true) from _aa;
select 'borcu biten kart arşivlenir' t, (select is_archived from accounts where id = k) ok from _aa;
create temp table _ri as select add_recurring(b, 'fixed_expense', 'Aidat', 50, 1) r from _aa;
select 'varsayılan hesabın bekleyen düzenli ödemesi varken arşivlenemez' t, raises(format('select set_account_archived(%L, true)', d)) ok from _ax;
update recurring_occurrences set status = 'paid', actual_amount = 50, paid_on = current_date where id = (select id from recurring_occurrences where item_id = (select r from _ri) order by due_date limit 1);
delete from recurring_occurrences where item_id = (select r from _ri) and status = 'planned';
create temp table _bb as select d, account_balance(d) bal, (select sum(account_balance(id)) from accounts where budget_id = b and kind = 'bank') tot from _aa, _ax;
select set_account_archived(d, true) from _bb;
select 'varsayılan hesap arşivlenince ödenmiş kayıtlar yerinde kalır, bakiyeler değişmez' t,
       account_balance(d) = bal and (select sum(account_balance(id)) from accounts where budget_id = b and kind = 'bank') = tot
   and not exists (select 1 from account_overview(b) where id = d) and find_default_cash_account(b) <> d ok from _bb, _aa;
create temp table _nd as select find_default_cash_account(b) nd from _aa;
select set_account_archived(d, false) from _bb;
select 'arşivden çıkan hesap listeye döner, varsayılan değişmez' t,
       exists (select 1 from account_overview(b) where id = d) and find_default_cash_account(b) = nd and account_balance(d) = bal ok from _bb, _aa, _nd;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select 'başkası sıralayamaz, istatistik dışı bırakamaz, arşivleyemez' t,
       raises(format('select reorder_accounts(%L, array[%L]::uuid[])', b, x)) and raises(format('select set_account_excluded(%L, true)', x))
   and raises(format('select set_account_archived(%L, true)', x)) ok from _aa;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

-- Kişisel borç / alacak: istatistik dışı ve arşiv
create temp table _db as select b, add_debt(b, 'Dosya Ali', 'lent', 700, current_date, current_date + 5, y) l,
       add_debt(b, 'Dosya Veli', 'borrowed', 300, current_date, current_date + 6, y) o, y from _aa;
create temp table _dn as select (select amount from net_worth_parts(b) where part = 'receivables') r,
       (select amount from net_worth_parts(b) where part = 'payables') p, account_balance(y) bal from _db;
select set_debt_excluded(l, true), set_debt_excluded(o, true) from _db;
select 'istatistik dışı borç: net varlık ve nakit akışından çıkar, listede ve takvimde kalır, hesap bakiyesi değişmez' t,
       (select amount from net_worth_parts(b) where part = 'receivables') = r - 700
   and (select amount from net_worth_parts(b) where part = 'payables') = p + 300 and account_balance(y) = bal
   and not exists (select 1 from cash_flow(b) where title like 'Dosya %' and kind in ('debt_in', 'debt_out'))
   and (select count(*) from cash_flow(b) where title like 'Dosya %' and kind = 'debt_issue') = 2
   and (select count(*) from debt_overview(b) where person like 'Dosya %') = 2
   and (select count(*) from upcoming_payments(b) where title like 'Dosya %') = 2 ok from _db, _dn;
select set_debt_excluded(l, false), set_debt_excluded(o, false), set_debt_archived(l, true), set_debt_archived(o, true) from _db;
select 'arşivdeki borç: liste, takvim, transfer hedefi ve toplamlardan çıkar, hesap bakiyesi değişmez' t,
       (select amount from net_worth_parts(b) where part = 'receivables') = r - 700
   and (select amount from net_worth_parts(b) where part = 'payables') = p + 300 and account_balance(y) = bal
   and not exists (select 1 from cash_flow(b) where title like 'Dosya %' and kind in ('debt_in', 'debt_out'))
   and not exists (select 1 from debt_overview(b) where person like 'Dosya %')
   and not exists (select 1 from upcoming_payments(b) where title like 'Dosya %')
   and not exists (select 1 from transfer_targets(b) where id = o) ok from _db, _dn;
select set_debt_archived(l, false), set_debt_archived(o, false) from _db;
select 'arşivden çıkan borç toplamlara ve listeye döner' t,
       (select amount from net_worth_parts(b) where part = 'receivables') = r and (select amount from net_worth_parts(b) where part = 'payables') = p
   and (select count(*) from debt_overview(b) where person like 'Dosya %') = 2 and exists (select 1 from transfer_targets(b) where id = o) ok from _db, _dn;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select 'başkası borcu istatistik dışı bırakamaz, arşivleyemez' t,
       raises(format('select set_debt_excluded(%L, true)', l)) and raises(format('select set_debt_archived(%L, true)', l)) ok from _db;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

-- Cari hesap: artı bakiye alacak, eksi bakiye borç; para alıp verme transfer, veresiye gider / gelir
create temp table _pa as select b, y, add_party(b, 'Cari Usta', 'person', 200) p, add_party(b, 'Cari Şirket', 'company', -1000) s from _aa;
create temp table _pn as select account_balance(y) bal, (select balance from liquidity(b)) liq, (select amount from net_worth_parts(b) where part = 'receivables') r,
       (select amount from net_worth_parts(b) where part = 'payables') p0, (select sum(amount) from net_worth_parts(b)) nw,
       (transaction_summary(b) ->> 'expense')::numeric ex, (transaction_summary(b) ->> 'income')::numeric inc,
       (select balance from cash_flow(b, current_date, 0) order by day desc limit 1) cf from _pa;
select 'cari: açılış bakiyesi alacak / borç olarak görünür, nakit hesaplara karışmaz' t,
       (select balance from party_overview(b) where id = p) = 200 and (select balance from party_overview(b) where id = s) = -1000
   and not exists (select 1 from account_overview(b) where id in (p, s)) and find_default_cash_account(b) not in (p, s) ok from _pa;
create temp table _pt as select add_transfer(y, p, 500, current_date) gave, add_transfer(s, y, 300, current_date) got from _pa;
select 'cari: verilen para alacağı, alınan para borcu artırır; gider ve gelir oluşmaz, net varlık değişmez' t,
       (select balance from party_overview(b) where id = p) = 700 and (select balance from party_overview(b) where id = s) = -1300
   and account_balance(y) = bal - 200 and (select balance from liquidity(b)) = liq - 200
   and (select amount from net_worth_parts(b) where part = 'receivables') = r + 500 and (select amount from net_worth_parts(b) where part = 'payables') = p0 - 300
   and (select sum(amount) from net_worth_parts(b)) = nw
   and (transaction_summary(b) ->> 'expense')::numeric = ex and (transaction_summary(b) ->> 'income')::numeric = inc ok from _pa, _pn;
select 'cari: alınan ve verilen para nakit akışına işler' t,
       (select sum(amount) from cash_flow(b, current_date, 0) where title in ('Cari Usta', 'Cari Şirket')) = -200 ok from _pa;
create temp table _pe as select add_transaction(b, 'expense', 900, current_date, p, null, 'Boya') bought, add_transaction(b, 'income', 400, current_date, s, null, 'Fatura') sold from _pa;
select 'cari: veresiye gider borç, gelir alacak yazar; nakit değişmez, raporlara girer; bakiye yön değiştirebilir' t,
       (select balance from party_overview(b) where id = p) = -200 and (select balance from party_overview(b) where id = s) = -900
   and (select balance from liquidity(b)) = liq - 200 and (transaction_summary(b) ->> 'expense')::numeric = ex + 900 and (transaction_summary(b) ->> 'income')::numeric = inc + 400
   and (select movement_count from party_overview(b) where id = p) = 2
   and (select count(*) from transaction_list(b, p_accounts => array[p])) = 2 ok from _pa, _pn;
select 'cari transfer hedeflerinde Cari olarak görünür' t, (select detail from transfer_targets(b) where id = p) = 'Cari' ok from _pa;
select delete_transfer(gave) from _pt;
select update_party(p, 'Cari Usta Ali', 'person', 0) from _pa;
select 'cari: hareket silinince ve açılış değişince bakiye düzelir' t, (select balance from party_overview(b) where id = p) = -900 and account_balance(y) = bal + 300 ok from _pa, _pn;
select 'hareketi olan carinin para birimi değişmez; tür ve ad denetlenir' t,
       raises(format('select update_party(%L, ''x'', ''person'', 0, ''USD'')', p)) and raises(format('select add_party(%L, ''x'', ''robot'')', b))
   and raises(format('select add_party(%L, '' '')', b)) ok from _pa;
select set_account_excluded(s, true) from _pa;
select 'istatistik dışı cari net varlığa girmez, listede kalır' t,
       (select amount from net_worth_parts(b) where part = 'payables') = p0 + 1000 - 900 and exists (select 1 from party_overview(b) where id = s and exclude_from_stats) ok from _pa, _pn;
select set_account_excluded(s, false), set_account_archived(s, true) from _pa;
select 'bakiyesi olan cari arşivlenir: liste, transfer hedefi ve net varlıktan çıkar, hesap bakiyesi değişmez' t,
       not exists (select 1 from party_overview(b) where id = s) and not exists (select 1 from transfer_targets(b) where id = s)
   and (select amount from net_worth_parts(b) where part = 'payables') = p0 + 1000 - 900 and account_balance(y) = bal + 300 ok from _pa, _pn;
select set_account_archived(s, false) from _pa;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select 'başkası cari ekleyemez, düzenleyemez' t,
       raises(format('select add_party(%L, ''x'')', b)) and raises(format('select update_party(%L, ''x'', ''person'', 0)', p)) ok from _pa;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
