-- İşlemler ekranı, üçüncü adım (Pro): kayıtlı filtreler.
-- Kişiye özel: ortak bütçede herkes kendi filtrelerini görür. Filtre, ekranın adres çubuğu
-- biçiminde (filterToQuery) saklanır; "Bu dönem" gibi hazır aralıklar göreli kalır.

create table saved_filters (
  id         uuid primary key default gen_random_uuid(),
  budget_id  uuid not null references budgets (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null check (length(btrim(name)) between 1 and 40),
  query      jsonb not null default '{}' check (jsonb_typeof(query) = 'object'),
  created_at timestamptz not null default now(),
  unique (budget_id, user_id, name)
);
create index saved_filters_owner on saved_filters (user_id, budget_id);
alter table saved_filters enable row level security;
create policy own_saved_filters_read on saved_filters for select
  using (user_id = auth.uid() and is_budget_member(budget_id));
create policy own_saved_filters_delete on saved_filters for delete
  using (user_id = auth.uid());

create or replace function saved_filter_limit() returns int language sql immutable as $$ select 20 $$;

-- Aynı adla kayıt varsa üzerine yazar. Yazma yalnızca buradan: Pro ve sınır denetimi.
create or replace function save_transaction_filter(p_budget uuid, p_name text, p_query jsonb)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_name text := btrim(p_name);
begin
  if auth.uid() is null then raise exception 'oturum yok'; end if;
  if not is_budget_member(p_budget) then raise exception 'bu bütçeye erişimin yok'; end if;
  if not is_pro() then raise exception 'pro_required'; end if;
  if v_name is null or length(v_name) = 0 then raise exception 'filtreye bir ad ver'; end if;
  if length(v_name) > 40 then raise exception 'ad en çok 40 karakter olabilir'; end if;

  select id into v_id from saved_filters where budget_id = p_budget and user_id = auth.uid() and name = v_name;
  if v_id is not null then
    update saved_filters set query = coalesce(p_query, '{}') where id = v_id;
    return v_id;
  end if;
  if (select count(*) from saved_filters where budget_id = p_budget and user_id = auth.uid()) >= saved_filter_limit() then
    raise exception 'saved_filter_limit';
  end if;
  insert into saved_filters (budget_id, user_id, name, query)
  values (p_budget, auth.uid(), v_name, coalesce(p_query, '{}')) returning id into v_id;
  return v_id;
end $$;

grant select, delete on saved_filters to authenticated;
grant execute on function save_transaction_filter(uuid, text, jsonb) to authenticated;
