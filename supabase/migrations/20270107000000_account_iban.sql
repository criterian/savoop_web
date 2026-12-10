-- Vadesiz hesaplara IBAN ve alıcı adı (paylaşmak için). IBAN boşluksuz, büyük harfle saklanır;
-- sağlama (mod 97) istemcide de denetlenir, veritabanı biçimi ve sağlamayı ayrıca denetler.

create or replace function iban_valid(p text) returns boolean
language plpgsql immutable as $$
declare s text; d text := ''; ch text; r int := 0; i int;
begin
  if p is null or p !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then return false; end if;
  if left(p, 2) = 'TR' and length(p) <> 26 then return false; end if;
  s := substr(p, 5) || left(p, 4);
  for i in 1..length(s) loop
    ch := substr(s, i, 1);
    d := d || case when ch ~ '[0-9]' then ch else (ascii(ch) - 55)::text end;
  end loop;
  for i in 1..length(d) loop
    r := (r * 10 + substr(d, i, 1)::int) % 97;
  end loop;
  return r = 1;
end $$;

alter table accounts
  add column iban text check (iban is null or iban_valid(iban)),
  add column iban_holder text check (iban_holder is null or length(iban_holder) between 1 and 120);

-- IBAN ve alıcı adını kaydet; boş değer temizler. Yalnızca vadesiz (banka) hesapta.
create or replace function set_account_iban(p_account uuid, p_iban text, p_holder text default null) returns void
language plpgsql as $$
declare a accounts; v text;
begin
  select * into a from accounts where id = p_account and deleted_at is null;
  if not found then raise exception 'hesap bulunamadı'; end if;
  if not can_edit_budget(a.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  v := nullif(upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g')), '');
  if v is not null and a.kind <> 'bank' then raise exception 'IBAN yalnızca banka hesabına eklenir'; end if;
  if v is not null and not iban_valid(v) then raise exception 'iban_invalid'; end if;
  update accounts set iban = v, iban_holder = nullif(trim(coalesce(p_holder, '')), '') where id = p_account;
end $$;

revoke execute on function set_account_iban(uuid, text, text) from public, anon;
grant execute on function set_account_iban(uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
