-- İade harcamanın üzerinden: tamamen ya da kısmi. İade, ödemenin yapıldığı hesaba / karta,
-- harcamanın kategorisiyle yazılır ve harcamaya bağlanır (refund_of). Harcama silinirse iadeleri de silinir.

alter table transactions add column refund_of uuid references transactions (id) on delete cascade;
create index transactions_refund_of on transactions (refund_of) where refund_of is not null;

-- Harcamanın henüz iade edilmemiş kısmı (hesabın para biriminde); p_except: düzenlenen iade hariç
create or replace function refundable_amount(p_txn uuid, p_except uuid default null)
returns numeric
language sql stable as $$
  select o.amount - coalesce((select sum(r.amount) from transactions r
                               where r.refund_of = o.id and r.kind = 'refund' and r.deleted_at is null
                                 and r.id is distinct from p_except), 0)
    from transactions o where o.id = p_txn;
$$;

create or replace function refund_transaction(
  p_original uuid, p_amount numeric default null, p_occurred_on date default current_date, p_description text default null
) returns uuid
language plpgsql as $$
declare o transactions; v_left numeric; v_amount numeric; v_id uuid; v_label text;
begin
  select * into o from transactions where id = p_original and deleted_at is null;
  if not found then raise exception 'harcama bulunamadı'; end if;
  if not can_edit_budget(o.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if o.kind <> 'expense' then raise exception 'yalnızca harcamalar iade edilebilir'; end if;

  v_left := refundable_amount(o.id);
  if v_left <= 0 then raise exception 'bu harcama zaten tamamen iade edilmiş'; end if;
  v_amount := coalesce(p_amount, v_left);   -- tutar yoksa tamamı
  if v_amount <= 0 then raise exception 'iade tutarı sıfırdan büyük olmalı'; end if;
  if v_amount > v_left then raise exception 'iade tutarı kalan tutardan (%) fazla olamaz', v_left; end if;
  if p_occurred_on < o.occurred_on then raise exception 'iade tarihi harcamadan önce olamaz'; end if;

  select coalesce(o.description, c.name, 'harcama') into v_label from categories c where c.id = o.category_id;
  v_label := coalesce(v_label, o.description, 'harcama');

  insert into transactions (budget_id, account_id, category_id, kind, occurred_on, amount, currency, amount_base,
                            description, refund_of, created_by)
  values (o.budget_id, o.account_id, o.category_id, 'refund', p_occurred_on, v_amount, o.currency, v_amount,
          coalesce(nullif(trim(p_description), ''), 'İade: ' || v_label), o.id, auth.uid())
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

  -- Harcamaya bağlı iade: tür ve hesap sabit, tutar kalan iade edilebilir tutarı aşamaz
  if t.refund_of is not null then
    if p_kind <> 'refund' then raise exception 'harcamaya bağlı iadenin türü değiştirilemez'; end if;
    if v_account <> t.account_id then raise exception 'iade, harcamanın yapıldığı hesaba yazılır; hesap değiştirilemez'; end if;
    if p_amount > refundable_amount(t.refund_of, t.id) then
      raise exception 'iade tutarı kalan tutardan (%) fazla olamaz', refundable_amount(t.refund_of, t.id);
    end if;
  end if;
  -- İadesi olan harcama: tür ve hesap değişmez, tutar iade edilenin altına inemez
  if exists (select 1 from transactions r where r.refund_of = t.id and r.deleted_at is null) then
    if p_kind <> 'expense' then raise exception 'iadesi olan harcamanın türü değiştirilemez'; end if;
    if v_account <> t.account_id then raise exception 'iadesi olan harcamanın hesabı değiştirilemez'; end if;
    if p_amount < t.amount - refundable_amount(t.id) then
      raise exception 'tutar iade edilen tutardan (%) az olamaz', t.amount - refundable_amount(t.id);
    end if;
  end if;

  update transactions
     set kind = p_kind, amount = p_amount, currency = v_cur,
         occurred_on = p_occurred_on, occurred_time = date_trunc('minute', p_occurred_time)::time, account_id = v_account, category_id = p_category,
         description = nullif(trim(p_description), ''),
         statement_id = case when v_account = t.account_id then statement_id end
   where id = p_id;
end $$;

revoke all on function refund_transaction(uuid, numeric, date, text) from public, anon;
grant execute on function refund_transaction(uuid, numeric, date, text) to authenticated;

notify pgrst, 'reload schema';
