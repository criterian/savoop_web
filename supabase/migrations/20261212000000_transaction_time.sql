-- Harcama ve iadelere saat: tarih aynen occurred_on'da kalır (dönem, ekstre ve projeksiyon bununla
-- hesaplanır), saat yalnızca kayıt ve sıralama için ayrı tutulur. Eski kayıtlarda saat boştur.

alter table transactions add column occurred_time time;

-- İmza değiştiği için önce eski sürümler kaldırılır (aynı adla iki fonksiyon kalmasın)
drop function add_transaction(uuid, txn_kind, numeric, date, uuid, uuid, text);
drop function update_transaction(uuid, txn_kind, numeric, date, uuid, uuid, text);

create function add_transaction(
  p_budget uuid, p_kind txn_kind, p_amount numeric, p_occurred_on date default current_date,
  p_account uuid default null, p_category uuid default null, p_description text default null,
  p_occurred_time time default null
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

  insert into transactions (budget_id, account_id, category_id, kind, occurred_on, occurred_time, amount, currency, amount_base,
                            description, created_by)
  values (p_budget, v_account, p_category, p_kind, p_occurred_on, date_trunc('minute', p_occurred_time)::time, p_amount, v_cur, p_amount,
          nullif(trim(p_description), ''), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create function update_transaction(
  p_id uuid, p_kind txn_kind, p_amount numeric, p_occurred_on date,
  p_account uuid default null, p_category uuid default null, p_description text default null,
  p_occurred_time time default null
) returns void
language plpgsql as $$
declare t transactions; v_account uuid; v_cur char(3); v_base char(3);
begin
  select * into t from transactions where id = p_id;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(t.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if t.kind not in ('expense', 'refund', 'income') or p_kind not in ('expense', 'refund', 'income') then
    raise exception 'bu işlem türü buradan düzenlenemez';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;

  v_account := coalesce(p_account, default_cash_account(t.budget_id));
  select a.currency, b.base_currency into v_cur, v_base
    from accounts a join budgets b on b.id = a.budget_id where a.id = v_account and a.budget_id = t.budget_id;
  if v_cur is null then raise exception 'hesap bu bütçeye ait değil'; end if;
  if v_cur <> v_base then raise exception 'döviz hesabı için kur desteği henüz yok'; end if;

  update transactions
     set kind = p_kind, amount = p_amount, amount_base = p_amount, currency = v_cur,
         occurred_on = p_occurred_on, occurred_time = date_trunc('minute', p_occurred_time)::time, account_id = v_account, category_id = p_category,
         description = nullif(trim(p_description), ''),
         statement_id = case when v_account = t.account_id then statement_id end
   where id = p_id;
end $$;

notify pgrst, 'reload schema';
