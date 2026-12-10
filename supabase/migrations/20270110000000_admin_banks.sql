-- Admin: banka kataloğunu düzenleme ve logo yükleme.
-- Logolar herkese açık "bank-logos" deposunda (yalnızca PNG/WebP, en çok 256 KB; SVG betik taşıyabileceği için kapalı).
-- Her yükleme yeni bir dosya adı alır; eski dosya silinir, böylece önbellek kendiliğinden yenilenir.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bank-logos', 'bank-logos', true, 262144, array['image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Yazma: yalnızca sahip rolündeki yönetici, iki adımlı doğrulamayla
create or replace function is_owner_admin() returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from admin_users where user_id = auth.uid() and role = 'owner')
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;
revoke execute on function is_owner_admin() from public, anon;
grant execute on function is_owner_admin() to authenticated;

drop policy if exists bank_logos_insert on storage.objects;
drop policy if exists bank_logos_update on storage.objects;
drop policy if exists bank_logos_delete on storage.objects;
create policy bank_logos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'bank-logos' and public.is_owner_admin());
create policy bank_logos_update on storage.objects for update to authenticated
  using (bucket_id = 'bank-logos' and public.is_owner_admin());
create policy bank_logos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'bank-logos' and public.is_owner_admin());

-- Liste: her banka ve onu kullanan hesap/kart sayısı (seçili olanlar)
create or replace function admin_banks() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  perform require_admin();
  return coalesce((
    select jsonb_agg(to_jsonb(b) || jsonb_build_object('chosen', (select count(*) from accounts a where a.bank_code = b.code and a.deleted_at is null))
                     order by b.sort_order, b.name)
      from banks b
  ), '[]');
end $$;

create or replace function admin_save_bank(
  p_code text, p_name text, p_initials text, p_color text, p_ink text, p_eft_code text, p_aliases text[], p_sort_order int, p_is_new boolean
) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_before jsonb; v_aliases text[];
begin
  perform require_admin('owner');
  p_code := lower(btrim(p_code));
  if p_code !~ '^[a-z0-9]{2,30}$' then raise exception 'invalid_bank_code'; end if;
  if coalesce(btrim(p_name), '') = '' or length(p_name) > 60 then raise exception 'invalid_bank_name'; end if;
  if coalesce(btrim(p_initials), '') = '' or length(btrim(p_initials)) > 3 then raise exception 'invalid_initials'; end if;
  if p_color !~ '^#[0-9A-Fa-f]{6}$' or p_ink !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'invalid_color'; end if;
  p_eft_code := nullif(btrim(coalesce(p_eft_code, '')), '');
  if p_eft_code is not null and p_eft_code !~ '^[0-9]{5}$' then raise exception 'invalid_eft_code'; end if;
  -- takma adlar istemcide sadeleştirilir; burada boşlar ve tekrarlar atılır
  select coalesce(array_agg(distinct x order by x), '{}') into v_aliases
    from (select btrim(lower(a)) as x from unnest(coalesce(p_aliases, '{}')) a) s
   where x <> '' and length(x) <= 40;

  select to_jsonb(b) into v_before from banks b where code = p_code;
  if p_is_new and v_before is not null then raise exception 'bank_exists'; end if;
  if not p_is_new and v_before is null then raise exception 'not_found'; end if;

  begin
    insert into banks (code, name, initials, color, ink, eft_code, aliases, sort_order, updated_at)
    values (p_code, btrim(p_name), upper(btrim(p_initials)), upper(p_color), upper(p_ink), p_eft_code, v_aliases, coalesce(p_sort_order, 0), now())
    on conflict (code) do update set
      name = excluded.name, initials = excluded.initials, color = excluded.color, ink = excluded.ink,
      eft_code = excluded.eft_code, aliases = excluded.aliases, sort_order = excluded.sort_order, updated_at = now();
  exception when unique_violation then
    raise exception 'eft_code_taken';
  end;

  perform admin_log(case when p_is_new then 'bank.create' else 'bank.update' end, null, v_before,
                    (select to_jsonb(b) from banks b where code = p_code), null);
end $$;

-- Logo yolu (dosya depoya istemciden yüklenir); null logoyu kaldırır. Eski yolu döner (silinmesi için).
create or replace function admin_set_bank_logo(p_code text, p_path text) returns text
language plpgsql security definer set search_path to 'public' as $$
declare v_old text;
begin
  perform require_admin('owner');
  select logo_path into v_old from banks where code = p_code;
  if not found then raise exception 'not_found'; end if;
  if p_path is not null and (p_path !~ '^[a-z0-9]{2,30}-[0-9]{10,16}\.(png|webp)$' or split_part(p_path, '-', 1) <> p_code) then
    raise exception 'invalid_logo_path';
  end if;
  update banks set logo_path = p_path, updated_at = now() where code = p_code;
  perform admin_log('bank.logo', null, jsonb_build_object('code', p_code, 'logo_path', v_old), jsonb_build_object('code', p_code, 'logo_path', p_path), null);
  return v_old;
end $$;

-- Silme: seçen hesaplar otomatik tanımaya döner (bank_code null)
create or replace function admin_delete_bank(p_code text) returns text
language plpgsql security definer set search_path to 'public' as $$
declare v_before jsonb; v_logo text;
begin
  perform require_admin('owner');
  select to_jsonb(b), b.logo_path into v_before, v_logo from banks b where code = p_code;
  if v_before is null then raise exception 'not_found'; end if;
  delete from banks where code = p_code;
  perform admin_log('bank.delete', null, v_before, null, null);
  return v_logo;
end $$;

revoke execute on function admin_banks() from public, anon;
revoke execute on function admin_save_bank(text, text, text, text, text, text, text[], int, boolean) from public, anon;
revoke execute on function admin_set_bank_logo(text, text) from public, anon;
revoke execute on function admin_delete_bank(text) from public, anon;
grant execute on function admin_banks() to authenticated;
grant execute on function admin_save_bank(text, text, text, text, text, text, text[], int, boolean) to authenticated;
grant execute on function admin_set_bank_logo(text, text) to authenticated;
grant execute on function admin_delete_bank(text) to authenticated;

notify pgrst, 'reload schema';
