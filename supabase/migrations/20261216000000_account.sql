-- Hesap ve üyelik yönetimi
-- * my_account(): ayarlar ekranının tek sorgusu (ad, üyelik, bütçe sayısı)
-- * update_display_name(): profili yoksa oluşturur
-- * delete_my_account(): kullanıcıyı ve yalnızca kendisine ait bütçeleri siler
-- Üyelik (subscriptions) satırını yalnızca mağaza / ödeme webhook'u yazar; istemci okur.

create or replace function my_account()
returns table (
  display_name text, tier plan_tier, status text, provider text,
  current_period_end timestamptz, member_since timestamptz, budget_count int
)
language sql stable security definer set search_path = public as $$
  select p.display_name,
         coalesce(s.tier, 'free'::plan_tier),
         coalesce(s.status, 'active'),
         s.provider,
         s.current_period_end,
         u.created_at,
         (select count(*)::int from budget_members m join budgets b on b.id = m.budget_id
           where m.user_id = u.id and b.deleted_at is null)
    from auth.users u
    left join profiles p on p.id = u.id
    left join subscriptions s on s.user_id = u.id
   where u.id = auth.uid();
$$;

create or replace function update_display_name(p_name text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_name text := nullif(btrim(p_name), '');
begin
  if auth.uid() is null then raise exception 'Oturum yok'; end if;
  if length(v_name) > 60 then raise exception 'Ad en fazla 60 karakter olabilir'; end if;
  insert into profiles (id, display_name) values (auth.uid(), v_name)
  on conflict (id) do update set display_name = excluded.display_name;
end $$;

-- Ortak bütçede başka sahip varsa bütçe kalır, yalnızca üyelik düşer;
-- tek sahibi bu kullanıcıysa bütçe ve tüm verisi silinir.
create or replace function delete_my_account()
returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_budget record;
  v_heir uuid;
begin
  if v_uid is null then raise exception 'Oturum yok'; end if;

  for v_budget in select b.id from budgets b
                   where b.created_by = v_uid
                      or exists (select 1 from budget_members m where m.budget_id = b.id and m.user_id = v_uid) loop
    select m.user_id into v_heir from budget_members m
     where m.budget_id = v_budget.id and m.user_id <> v_uid and m.role = 'owner'
     order by m.created_at limit 1;
    if v_heir is null then
      delete from budgets where id = v_budget.id;
    else
      update budgets set created_by = v_heir where id = v_budget.id and created_by = v_uid;
      delete from budget_members where budget_id = v_budget.id and user_id = v_uid;
    end if;
  end loop;

  -- Paylaşılan bütçelerde kalan kayıtlar kişisiz kalır
  update transactions set created_by = null where created_by = v_uid;
  update installment_plans set created_by = null where created_by = v_uid;
  update statement_imports set created_by = null where created_by = v_uid;

  delete from auth.users where id = v_uid;
end $$;

revoke all on function my_account() from public, anon;
revoke all on function update_display_name(text) from public, anon;
revoke all on function delete_my_account() from public, anon;
grant execute on function my_account() to authenticated;
grant execute on function update_display_name(text) to authenticated;
grant execute on function delete_my_account() to authenticated;

notify pgrst, 'reload schema';
