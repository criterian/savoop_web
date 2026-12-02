-- Ortak bütçe: davet kodu, üyeler ve roller, birden çok bütçe arasında geçiş
-- Roller: owner (sahip: her şey + üye yönetimi), editor (kayıt ekler/düzenler), viewer (yalnızca görür).
-- Davet tek kullanımlıktır, 7 gün geçerlidir; kodu bilen ve oturum açmış herkes kabul edebilir.

create table budget_invites (
  id           uuid primary key default gen_random_uuid(),
  budget_id    uuid not null references budgets (id) on delete cascade,
  code         text not null unique,
  role         member_role not null default 'editor' check (role in ('editor', 'viewer')),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_by  uuid references auth.users (id) on delete set null,
  accepted_at  timestamptz,
  revoked_at   timestamptz
);
create index budget_invites_budget on budget_invites (budget_id);

-- İstemci tabloya doğrudan erişmez; her şey aşağıdaki fonksiyonlarla
alter table budget_invites enable row level security;

create or replace function is_budget_owner(p_budget uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from budget_members
                 where budget_id = p_budget and user_id = auth.uid() and role = 'owner');
$$;

-- "ABCD-EFGH-JKLM": karışan harfler (0/O, 1/I/L) yok, 12 karakter ≈ 60 bit
create or replace function new_invite_code() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  v_alpha constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
  v_code text := '';
  i int;
begin
  -- uuid v4'ün sabit bitlerini atlamak için her uuid'nin ilk 6 baytı kullanılır
  for i in 0..11 loop
    v_code := v_code || substr(v_alpha, 1 + (get_byte(v_bytes, (i / 6) * 16 + (i % 6)) % length(v_alpha)), 1);
  end loop;
  return substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4);
end $$;

-- Kullanıcının girdiği kodu sadeleştirir: boşluk, tire, küçük harf
create or replace function normalize_invite_code(p_code text) returns text
language sql immutable as $$
  select substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4)
    from (select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) c) s;
$$;

create or replace function create_budget_invite(p_budget uuid, p_role member_role default 'editor')
returns table (id uuid, code text, role member_role, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if not is_budget_owner(p_budget) then raise exception 'Davet yalnızca bütçe sahibi tarafından oluşturulabilir'; end if;
  if p_role not in ('editor', 'viewer') then raise exception 'Davet rolü düzenleyen ya da izleyen olmalı'; end if;
  if (select count(*) from budget_invites i where i.budget_id = p_budget and i.accepted_at is null
        and i.revoked_at is null and i.expires_at > now()) >= 10 then
    raise exception 'En fazla 10 açık davet olabilir; kullanılmayanları iptal et';
  end if;
  loop
    v_code := new_invite_code();
    exit when not exists (select 1 from budget_invites i where i.code = v_code);
  end loop;
  return query
    insert into budget_invites (budget_id, code, role, created_by)
    values (p_budget, v_code, p_role, auth.uid())
    returning budget_invites.id, budget_invites.code, budget_invites.role, budget_invites.expires_at;
end $$;

create or replace function list_budget_invites(p_budget uuid)
returns table (id uuid, code text, role member_role, created_at timestamptz, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, i.code, i.role, i.created_at, i.expires_at
    from budget_invites i
   where i.budget_id = p_budget and is_budget_owner(p_budget)
     and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
   order by i.created_at desc;
$$;

create or replace function revoke_budget_invite(p_invite uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update budget_invites set revoked_at = now()
   where id = p_invite and revoked_at is null and accepted_at is null and is_budget_owner(budget_id);
  if not found then raise exception 'Davet bulunamadı'; end if;
end $$;

-- Kabul ekranı için: kodu bilen oturumlu kullanıcı bütçenin adını ve daveti göreni görür
create or replace function invite_preview(p_code text)
returns table (budget_name text, inviter text, role member_role, state text)
language sql stable security definer set search_path = public as $$
  select b.name,
         coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1)),
         i.role,
         case
           when exists (select 1 from budget_members m where m.budget_id = i.budget_id and m.user_id = auth.uid()) then 'member'
           when i.revoked_at is not null or i.accepted_at is not null then 'used'
           when i.expires_at <= now() then 'expired'
           else 'valid'
         end
    from budget_invites i
    join budgets b on b.id = i.budget_id and b.deleted_at is null
    left join auth.users u on u.id = i.created_by
    left join profiles p on p.id = i.created_by
   where i.code = normalize_invite_code(p_code) and auth.uid() is not null;
$$;

create or replace function accept_budget_invite(p_code text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_inv budget_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'Oturum yok'; end if;
  select * into v_inv from budget_invites where code = normalize_invite_code(p_code) for update;
  if not found then raise exception 'Davet kodu bulunamadı'; end if;
  if exists (select 1 from budget_members where budget_id = v_inv.budget_id and user_id = auth.uid()) then
    raise exception 'Bu bütçenin zaten üyesisin';
  end if;
  if v_inv.revoked_at is not null or v_inv.accepted_at is not null then raise exception 'Bu davet zaten kullanılmış ya da iptal edilmiş'; end if;
  if v_inv.expires_at <= now() then raise exception 'Bu davetin süresi dolmuş; yeni bir davet iste'; end if;

  insert into budget_members (budget_id, user_id, role) values (v_inv.budget_id, auth.uid(), v_inv.role);
  update budget_invites set accepted_by = auth.uid(), accepted_at = now() where id = v_inv.id;
  return v_inv.budget_id;
end $$;

-- Üyeler: bütçenin her üyesi listeyi görür
create or replace function budget_members_overview(p_budget uuid)
returns table (user_id uuid, name text, email text, role member_role, is_me boolean, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id,
         coalesce(nullif(p.display_name, ''), split_part(u.email, '@', 1)),
         u.email::text, m.role, m.user_id = auth.uid(), m.created_at
    from budget_members m
    join auth.users u on u.id = m.user_id
    left join profiles p on p.id = m.user_id
   where m.budget_id = p_budget and is_budget_member(p_budget)
   order by (m.role = 'owner') desc, m.created_at;
$$;

create or replace function set_member_role(p_budget uuid, p_user uuid, p_role member_role)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_budget_owner(p_budget) then raise exception 'Rolleri yalnızca bütçe sahibi değiştirebilir'; end if;
  if p_role <> 'owner' and not exists (select 1 from budget_members where budget_id = p_budget
                                          and role = 'owner' and user_id <> p_user) then
    raise exception 'Bütçenin en az bir sahibi kalmalı';
  end if;
  update budget_members set role = p_role where budget_id = p_budget and user_id = p_user;
  if not found then raise exception 'Üye bulunamadı'; end if;
end $$;

-- Sahip başkasını çıkarır; herkes kendisi ayrılabilir (son sahip ayrılamaz)
create or replace function remove_budget_member(p_budget uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user <> auth.uid() and not is_budget_owner(p_budget) then
    raise exception 'Üyeleri yalnızca bütçe sahibi çıkarabilir';
  end if;
  if exists (select 1 from budget_members where budget_id = p_budget and user_id = p_user and role = 'owner')
     and not exists (select 1 from budget_members where budget_id = p_budget and role = 'owner' and user_id <> p_user) then
    raise exception 'Bütçenin en az bir sahibi kalmalı; önce başka birini sahip yap';
  end if;
  delete from budget_members where budget_id = p_budget and user_id = p_user;
  if not found then raise exception 'Üye bulunamadı'; end if;
  -- Bütçeyi oluşturan ayrıldıysa kayıt sahipliği kalan sahibe geçer
  update budgets set created_by = (select m.user_id from budget_members m where m.budget_id = p_budget
                                     and m.role = 'owner' order by m.created_at limit 1)
   where id = p_budget and created_by = p_user;
end $$;

-- Bütçe değiştirici: üyesi olunan bütçeler, rol ve üye sayısıyla
create or replace function my_budgets()
returns table (id uuid, name text, role member_role, member_count int, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select b.id, b.name, m.role,
         (select count(*)::int from budget_members x where x.budget_id = b.id),
         b.created_at
    from budget_members m
    join budgets b on b.id = m.budget_id and b.deleted_at is null
   where m.user_id = auth.uid()
   order by b.created_at;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'is_budget_owner(uuid)', 'create_budget_invite(uuid, member_role)', 'list_budget_invites(uuid)',
    'revoke_budget_invite(uuid)', 'invite_preview(text)', 'accept_budget_invite(text)',
    'budget_members_overview(uuid)', 'set_member_role(uuid, uuid, member_role)',
    'remove_budget_member(uuid, uuid)', 'my_budgets()']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  revoke all on function new_invite_code() from public, anon, authenticated;
end $$;

notify pgrst, 'reload schema';
