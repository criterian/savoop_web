-- Transfer ve kart ödemesi kayıtları düzenlenip silinebilir; kart ödemesinde ekstrenin durumu da yeniden belirlenir.

-- Ekstrenin durumu kalan ödemelerine göre: hiç ödeme yoksa açık, kalan yoksa ödenmiş, yoksa kısmen ödenmiş
create function refresh_statement_status(p_statement uuid) returns void language sql as $$
  update card_statements s
     set status = case when t.paid <= 0 then 'open' when t.remaining <= 0.005 then 'paid' else 'partially_paid' end::statement_status
    from v_statement_totals t
   where s.id = p_statement and t.statement_id = s.id;
$$;

create function delete_transfer(p_id uuid) returns void language plpgsql as $$
declare t transactions;
begin
  select * into t from transactions where id = p_id and deleted_at is null for update;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(t.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if t.kind not in ('transfer', 'card_payment') then raise exception 'bu işlem türü buradan düzenlenemez'; end if;
  -- kapanmış vadeli hesaba para geri dönmesin
  if t.kind = 'transfer' and exists (select 1 from accounts where id in (t.account_id, t.counter_account_id) and is_archived) then
    raise exception 'kapatılmış hesabın transferi değiştirilemez';
  end if;
  delete from transactions where id = p_id;
  if t.statement_id is not null then perform refresh_statement_status(t.statement_id); end if;
end $$;

-- p_to yalnızca transferde kullanılır; kart ödemesinin kartı ve ekstresi sabittir
create function update_transfer(p_id uuid, p_amount numeric, p_occurred_on date, p_from uuid, p_to uuid default null,
                                p_counter_amount numeric default null, p_description text default null, p_occurred_time time default null)
returns void language plpgsql as $$
declare t transactions; f accounts; d accounts; st v_statement_totals; v_base char(3); v_amount_base numeric; v_max numeric;
begin
  select * into t from transactions where id = p_id and deleted_at is null for update;
  if not found then raise exception 'kayıt bulunamadı'; end if;
  if not can_edit_budget(t.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if t.kind not in ('transfer', 'card_payment') then raise exception 'bu işlem türü buradan düzenlenemez'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'tutar sıfırdan büyük olmalı'; end if;
  if p_occurred_on is null then raise exception 'tarih gerekli'; end if;
  p_amount := round(p_amount, 2);
  perform check_source_account(t.budget_id, p_from);
  select * into f from accounts where id = p_from;
  v_base := budget_base(t.budget_id);

  if t.kind = 'card_payment' then
    if t.statement_id is not null then
      select * into st from v_statement_totals where statement_id = t.statement_id;
      v_max := greatest(t.amount, st.total - (st.paid - t.amount));
      if p_amount > v_max + 0.005 then raise exception 'tutar kart borcundan fazla olamaz (borç: %)', tr_money(v_max); end if;
    end if;
    update transactions
       set account_id = f.id, amount = p_amount, currency = f.currency, occurred_on = p_occurred_on,
           occurred_time = date_trunc('minute', p_occurred_time)::time
     where id = p_id;
    if t.statement_id is not null then perform refresh_statement_status(t.statement_id); end if;
    return;
  end if;

  if exists (select 1 from accounts where id in (t.account_id, t.counter_account_id) and is_archived) then
    raise exception 'kapatılmış hesabın transferi değiştirilemez';
  end if;
  perform check_source_account(t.budget_id, p_to);
  select * into d from accounts where id = p_to;
  if f.id = d.id then raise exception 'gönderen ve alan hesap farklı olmalı'; end if;
  if f.currency = d.currency then
    p_counter_amount := null;
    v_amount_base := to_base(p_amount, f.currency, t.budget_id);
  else
    if p_counter_amount is null or p_counter_amount <= 0 then
      raise exception 'para birimleri farklı: % hesabına geçen % tutarını yaz', d.name, d.currency;
    end if;
    v_amount_base := case when f.currency = v_base then p_amount
                          when d.currency = v_base then p_counter_amount
                          else to_base(p_amount, f.currency, t.budget_id) end;
  end if;
  -- tutar ve hesaplar aynı kaldıysa o günkü kur karşılığı korunur
  if f.id = t.account_id and d.id = t.counter_account_id and p_amount = t.amount
     and round(p_counter_amount, 2) is not distinct from t.counter_amount then
    v_amount_base := t.amount_base;
  end if;
  if v_amount_base is null then raise exception '% için kur bulunamadı', f.currency; end if;

  update transactions
     set account_id = f.id, counter_account_id = d.id, amount = p_amount, counter_amount = round(p_counter_amount, 2), currency = f.currency,
         fx_rate = round(v_amount_base / p_amount, 8), amount_base = v_amount_base, occurred_on = p_occurred_on,
         occurred_time = date_trunc('minute', p_occurred_time)::time, description = coalesce(nullif(trim(p_description), ''), 'Transfer')
   where id = p_id;
end $$;

notify pgrst, 'reload schema';
