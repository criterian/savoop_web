-- KMH ödeme günü: vadesiz hesapta ayın hangi günü KMH faizi işler / ödeme beklenir.
-- KMH kullanılıyorsa (bakiye eksi) o gün yaklaşan ödemelerde görünür ve kart son ödemesi gibi hatırlatılır.

alter table accounts
  add column overdraft_due_day smallint check (overdraft_due_day between 1 and 31);

create or replace function set_account_overdraft_due_day(p_account uuid, p_day int) returns void
language plpgsql as $$
declare a accounts;
begin
  select * into a from accounts where id = p_account and deleted_at is null;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_day is not null and a.kind <> 'bank' then raise exception 'KMH ödeme günü yalnızca banka hesabına eklenir'; end if;
  if p_day is not null and (p_day < 1 or p_day > 31) then raise exception 'KMH ödeme günü 1 ile 31 arasında olmalı'; end if;
  update accounts set overdraft_due_day = p_day where id = p_account;
end $$;

revoke execute on function set_account_overdraft_due_day(uuid, int) from public, anon;
grant execute on function set_account_overdraft_due_day(uuid, int) to authenticated;

create or replace function upcoming_payments(p_budget uuid, p_from date default current_date, p_days integer default 30)
returns table(due_date date, kind text, title text, account_name text, amount numeric, original_due_date date, is_estimate boolean)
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
         case d.direction when 'borrowed' then d.person || ' · borç' else d.person || ' · alacak' end
           || case when d.currency <> budget_base(p_budget) then ' (' || d.currency || ')' else '' end,
         null, to_base(v.remaining, d.currency, p_budget), null, d.currency <> budget_base(p_budget)
    from personal_debts d
    join v_debt_balances v on v.debt_id = d.id
   where d.budget_id = p_budget and v.remaining > 0 and d.due_date between p_from and p_from + p_days
  union all
  select p.due_date, 'planned', p.name, acc.name, p.amount, null, false
    from planned_items p
    left join accounts acc on acc.id = p.account_id
   where p.budget_id = p_budget and p.kind = 'expense' and p.transaction_id is null and p.certainty = 'expected'
     and p.due_date between p_from and p_from + p_days
  union all
  -- vadeli hesap vade sonu (bakiye + beklenen net faiz), TL karşılığı
  select o.deposit_end, 'deposit_due', o.name, o.name, to_base(o.balance + o.expected_interest, o.currency, p_budget), null, true
    from deposit_overview(p_budget, p_from) o
   where o.deposit_end between p_from and p_from + p_days
  union all
  -- KMH ödeme günü: bugün KMH kullanılıyorsa kullanılan tutar (TL karşılığı)
  select k.d, 'overdraft_due', a.name, a.name, to_base(-b.bal, a.currency, p_budget), null, true
    from accounts a
    cross join lateral (select account_balance(a.id, p_from) as bal) b
    cross join lateral (
      select clamp_day(extract(year from m)::int, extract(month from m)::int, a.overdraft_due_day) as d
        from generate_series(date_trunc('month', p_from), (p_from + p_days)::timestamp, interval '1 month') m
    ) k
   where a.budget_id = p_budget and a.kind = 'bank' and a.deleted_at is null and not a.is_archived
     and a.overdraft_due_day is not null and b.bal < 0
     and k.d between p_from and p_from + p_days
   order by 1, 2
$$;

create or replace function pending_push_reminders(p_now timestamp with time zone default now())
returns table(user_id uuid, token text, reminder_key text, title text, body text)
language sql stable security definer set search_path to 'public' as $$
  with prefs as (
    select np.*, (p_now at time zone np.timezone)::date as local_day
      from notification_prefs np
     where np.enabled and extract(hour from p_now at time zone np.timezone) = np.hour
  ),
  offsets as (
    select p.user_id, p.local_day, p.statement_cut, o.off
      from prefs p
      cross join lateral (select distinct unnest(array[p.days_before, 0]) as off) o
  ),
  items as (
    select o.user_id as uid, o.off, u.*
      from offsets o
      join budget_members m on m.user_id = o.user_id
      cross join lateral upcoming_payments(m.budget_id, o.local_day, o.off) u
     where u.due_date = o.local_day + o.off
       and (u.kind <> 'card_statement' or (o.statement_cut and o.off = 0))
  ),
  tok as (
    select t.user_id, t.token, app_lang(coalesce(pr.language, t.language)) as lang
      from push_tokens t
      left join profiles pr on pr.id = t.user_id
  ),
  base as (
    select i.uid, k.token, k.lang, i.kind, i.title as name, i.amount, i.is_estimate, i.account_name,
           i.kind || ':' || i.title || ':' || i.due_date || ':' || i.off as reminder_key,
           case i.off when 0 then push_text(k.lang, 'reminders.today')
                      when 1 then push_text(k.lang, 'reminders.tomorrow')
                      else push_text(k.lang, 'reminders.inDays', '{}', i.off) end as wh,
           case when coalesce(i.amount, 0) > 0
                then case when i.is_estimate then '~' else '' end || push_money(k.lang, i.amount) end as money
      from items i
      join tok k on k.user_id = i.uid
  ),
  msgs as (
    select b.uid, b.token, b.reminder_key,
           case
             when b.kind = 'card_statement' then push_text(b.lang, 'reminders.cutTitle', jsonb_build_object('title', b.name))
             when b.kind = 'card_due' then push_text(b.lang, 'reminders.cardDueTitle', jsonb_build_object('title', b.name, 'when', b.wh))
             when b.kind = 'overdraft_due' then push_text(b.lang, 'push.overdraftTitle', jsonb_build_object('title', b.name, 'when', b.wh))
             when b.kind = 'deposit_due' then push_text(b.lang, 'push.depositTitle', jsonb_build_object('title', b.name, 'when', b.wh))
             when b.kind in ('debt_in', 'debt_out') then push_text(b.lang, 'push.debtTitle', jsonb_build_object('title', b.name, 'when', b.wh))
             else push_text(b.lang, 'reminders.dueTitle', jsonb_build_object('title', b.name, 'when', b.wh))
           end as title,
           case
             when b.kind = 'card_statement' then
               case when coalesce(b.amount, 0) > 0
                    then push_text(b.lang, 'reminders.cutBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
                    else push_text(b.lang, 'reminders.cutBodyNoAmount') end
             when b.kind = 'card_due' then
               case when b.money is not null
                    then push_text(b.lang, 'reminders.cardDueBody', jsonb_build_object('amount', b.money))
                    else push_text(b.lang, 'reminders.cardDueBodyNoAmount') end
             when b.kind = 'overdraft_due' then push_text(b.lang, 'push.overdraftBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
             when b.kind = 'deposit_due' then push_text(b.lang, 'push.depositBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
             when b.kind = 'debt_in' then push_text(b.lang, 'push.debtInBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
             when b.kind = 'debt_out' then push_text(b.lang, 'push.debtOutBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
             else coalesce(b.money, push_text(b.lang, 'reminders.amountUnknown')) || coalesce(' · ' || b.account_name, '')
           end as body
      from base b
  )
  select m.uid, m.token, m.reminder_key, m.title, m.body
    from msgs m
   where not exists (select 1 from push_log l where l.user_id = m.uid and l.reminder_key = m.reminder_key);
$$;

insert into i18n_texts (lang, key, value) values
  ('tr', 'push.overdraftTitle', '{title} · KMH ödemesi {when}'),
  ('tr', 'push.overdraftBody', 'Kullanılan KMH {amount}. Faiz işlemeden önce hesaba para yatır.'),
  ('en', 'push.overdraftTitle', '{title} · overdraft payment {when}'),
  ('en', 'push.overdraftBody', '{amount} of overdraft in use. Top up the account before interest is charged.'),
  ('de', 'push.overdraftTitle', '{title} · Dispo-Zahlung {when}'),
  ('de', 'push.overdraftBody', '{amount} Dispo genutzt. Zahle vor der Zinsbelastung auf das Konto ein.'),
  ('fr', 'push.overdraftTitle', '{title} · paiement du découvert {when}'),
  ('fr', 'push.overdraftBody', 'Découvert utilisé : {amount}. Alimente le compte avant le prélèvement des intérêts.'),
  ('it', 'push.overdraftTitle', '{title} · pagamento fido {when}'),
  ('it', 'push.overdraftBody', 'Fido utilizzato: {amount}. Versa sul conto prima dell''addebito degli interessi.'),
  ('es', 'push.overdraftTitle', '{title} · pago del descubierto {when}'),
  ('es', 'push.overdraftBody', 'Descubierto usado: {amount}. Ingresa dinero antes de que se cobren los intereses.'),
  ('pt', 'push.overdraftTitle', '{title} · pagamento do cheque especial {when}'),
  ('pt', 'push.overdraftBody', 'Cheque especial usado: {amount}. Deposite antes da cobrança dos juros.'),
  ('ru', 'push.overdraftTitle', '{title} · платёж по овердрафту {when}'),
  ('ru', 'push.overdraftBody', 'Использовано овердрафта: {amount}. Пополните счёт до начисления процентов.'),
  ('zh', 'push.overdraftTitle', '{title} · 透支还款{when}'),
  ('zh', 'push.overdraftBody', '已用透支 {amount}。请在计息前向账户存款。'),
  ('ar', 'push.overdraftTitle', '{title} · سداد السحب على المكشوف {when}'),
  ('ar', 'push.overdraftBody', 'المستخدم من السحب على المكشوف {amount}. أودِع في الحساب قبل احتساب الفائدة.')
on conflict (lang, key) do update set value = excluded.value;

notify pgrst, 'reload schema';
