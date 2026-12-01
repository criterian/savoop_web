-- Kategori ve alt kategori yönetimi. İki seviye: kategori → alt kategori.
-- Tahmini bütçe üst kategori düzeyindedir; alt kategorilerin harcamaları üst kategoriye toplanır.

create index if not exists categories_budget_parent on categories (budget_id, parent_id) where deleted_at is null;

-- Aynı düzeyde aynı ad olamaz (büyük/küçük harf ayrımı yok, silinmişler hariç)
create function check_category_name(p_budget uuid, p_kind category_kind, p_parent uuid, p_name text, p_except uuid)
returns void language plpgsql stable as $$
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'kategori adı gerekli'; end if;
  if exists (select 1 from categories c
              where c.budget_id = p_budget and c.kind = p_kind and c.deleted_at is null
                and c.parent_id is not distinct from p_parent and lower(c.name) = lower(trim(p_name))
                and c.id is distinct from p_except) then
    raise exception 'bu adla bir kategori zaten var';
  end if;
end $$;

-- Üst kategori: aynı bütçede, aynı türde, kendisi alt kategori olmayan
create function check_category_parent(p_budget uuid, p_kind category_kind, p_parent uuid) returns void
language plpgsql stable as $$
begin
  if p_parent is null then return; end if;
  if not exists (select 1 from categories where id = p_parent and budget_id = p_budget and deleted_at is null) then
    raise exception 'üst kategori bulunamadı';
  end if;
  if exists (select 1 from categories where id = p_parent and parent_id is not null) then
    raise exception 'alt kategorinin altına kategori eklenemez';
  end if;
  if exists (select 1 from categories where id = p_parent and kind <> p_kind) then
    raise exception 'üst kategori aynı türde (gider / gelir) olmalı';
  end if;
end $$;

create function add_category(p_budget uuid, p_kind category_kind, p_name text, p_parent uuid default null,
                             p_include_in_estimate boolean default true) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  if not can_edit_budget(p_budget) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  perform check_category_parent(p_budget, p_kind, p_parent);
  perform check_category_name(p_budget, p_kind, p_parent, p_name, null);
  insert into categories (budget_id, kind, name, parent_id, include_in_estimate, sort_order)
  values (p_budget, p_kind, trim(p_name), p_parent, p_kind = 'expense' and coalesce(p_include_in_estimate, true),
          (select coalesce(max(sort_order), 0) + 1 from categories
            where budget_id = p_budget and parent_id is not distinct from p_parent))
  returning id into v_id;
  return v_id;
end $$;

create function update_category(p_category uuid, p_name text, p_parent uuid default null,
                                p_include_in_estimate boolean default true) returns void
language plpgsql as $$
declare c categories;
begin
  select * into c from categories where id = p_category and deleted_at is null;
  if not found then raise exception 'kategori bulunamadı'; end if;
  if not can_edit_budget(c.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  if p_parent = p_category then raise exception 'kategori kendi altına taşınamaz'; end if;
  if p_parent is not null and exists (select 1 from categories where parent_id = p_category and deleted_at is null) then
    raise exception 'alt kategorileri olan bir kategori başka bir kategorinin altına taşınamaz';
  end if;
  perform check_category_parent(c.budget_id, c.kind, p_parent);
  perform check_category_name(c.budget_id, c.kind, p_parent, p_name, p_category);
  update categories
     set name = trim(p_name), parent_id = p_parent,
         include_in_estimate = c.kind = 'expense' and coalesce(p_include_in_estimate, true),
         sort_order = case when parent_id is distinct from p_parent
                           then (select coalesce(max(sort_order), 0) + 1 from categories
                                  where budget_id = c.budget_id and parent_id is not distinct from p_parent)
                           else sort_order end
   where id = p_category;
end $$;

-- Sıra değiştir: aynı düzeydeki komşusuyla yer değiştirir (p_dir: -1 yukarı, 1 aşağı)
create function move_category(p_category uuid, p_dir int) returns void
language plpgsql as $$
declare c categories; n categories;
begin
  select * into c from categories where id = p_category and deleted_at is null;
  if not found then raise exception 'kategori bulunamadı'; end if;
  if not can_edit_budget(c.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  -- önce bu düzeyi 1..n olarak sırala (eşit sıra değerleri olabilir)
  update categories x set sort_order = r.rn
    from (select id, row_number() over (order by sort_order, created_at, name) rn from categories
           where budget_id = c.budget_id and kind = c.kind and parent_id is not distinct from c.parent_id
             and deleted_at is null) r
   where x.id = r.id;
  select * into c from categories where id = p_category;
  select * into n from categories
   where budget_id = c.budget_id and kind = c.kind and parent_id is not distinct from c.parent_id and deleted_at is null
     and sort_order = c.sort_order + sign(p_dir)::int;
  if not found then return; end if;
  update categories set sort_order = n.sort_order where id = c.id;
  update categories set sort_order = c.sort_order where id = n.id;
end $$;

-- Sil: kategori ve alt kategorileri kaldırılır. Hedef verilirse işlemler, düzenli ve planlı kalemler
-- oraya taşınır; verilmezse geçmiş kayıtlar kategori adını korur ama tahminlere girmez.
create function delete_category(p_category uuid, p_move_to uuid default null) returns int
language plpgsql as $$
declare c categories; t categories; v_ids uuid[]; v_moved int := 0;
begin
  select * into c from categories where id = p_category and deleted_at is null;
  if not found then raise exception 'kategori bulunamadı'; end if;
  if not can_edit_budget(c.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;
  select array_agg(id) into v_ids from categories where (id = p_category or parent_id = p_category) and deleted_at is null;

  if p_move_to is not null then
    select * into t from categories where id = p_move_to and budget_id = c.budget_id and deleted_at is null;
    if not found then raise exception 'taşınacak kategori bulunamadı'; end if;
    if t.id = any(v_ids) then raise exception 'silinen kategorinin kendisine ya da altına taşınamaz'; end if;
    if t.kind <> c.kind then raise exception 'taşınacak kategori aynı türde olmalı'; end if;
    update transactions set category_id = t.id where category_id = any(v_ids);
    get diagnostics v_moved = row_count;
    update recurring_items set category_id = t.id where category_id = any(v_ids);
    update planned_items set category_id = t.id where category_id = any(v_ids);
  end if;

  delete from category_estimates where category_id = any(v_ids);
  update categories set deleted_at = now() where id = any(v_ids);
  return v_moved;
end $$;

-- Ayarlar ekranı: ağaç sırasıyla (üst kategori, ardından alt kategorileri) ve kullanım sayısı
create function category_tree(p_budget uuid)
returns table (id uuid, parent_id uuid, kind category_kind, name text, include_in_estimate boolean,
               sort_order int, depth int, usage int)
language sql stable as $$
  select c.id, c.parent_id, c.kind, c.name, c.include_in_estimate, c.sort_order,
         case when c.parent_id is null then 0 else 1 end,
         (select count(*)::int from transactions t where t.category_id = c.id and t.deleted_at is null)
    from categories c
    left join categories p on p.id = c.parent_id
   where c.budget_id = p_budget and c.deleted_at is null and (c.parent_id is null or p.deleted_at is null)
   order by c.kind, coalesce(p.sort_order, c.sort_order), coalesce(p.created_at, c.created_at),
            coalesce(p.id, c.id), c.parent_id nulls first, c.sort_order, c.name
$$;

-- Tahmin üst kategori düzeyinde: alt kategorilerin harcamaları da sayılır
create or replace function category_estimate(p_budget uuid, p_category uuid, p_period_start date,
                                  p_today date default current_date) returns numeric
language plpgsql stable as $$
declare b budgets; manual numeric; first_txn date; n int; spent numeric; ps date;
begin
  select amount into manual from category_estimates
   where budget_id = p_budget and category_id = p_category and period_start = p_period_start;
  if manual is not null then return manual; end if;

  select * into b from budgets where id = p_budget;
  select min(occurred_on) into first_txn from transactions
   where budget_id = p_budget and deleted_at is null;
  if first_txn is null then return 0; end if;

  -- geriye doğru en fazla 3 tam dönem, ilk işlemden öncesine gitmeden
  n := 0; spent := 0;
  ps := least(p_period_start, (budget_period(b.period_start_day, p_today)).period_start);
  for i in 1..3 loop
    ps := (budget_period(b.period_start_day, ps - 1)).period_start;
    exit when (budget_period(b.period_start_day, ps)).period_end < first_txn;
    n := n + 1;
    spent := spent + coalesce((
      select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
        from transactions t
       where t.budget_id = p_budget and t.deleted_at is null
         and t.category_id in (select x.id from categories x where x.id = p_category or x.parent_id = p_category)
         and t.kind in ('expense', 'refund') and t.occurrence_id is null
         and t.occurred_on between ps and (budget_period(b.period_start_day, ps)).period_end), 0);
  end loop;

  return case when n = 0 then 0 else round(spent / n, 2) end;
end $$;

-- Projeksiyon: yalnızca üst kategoriler; gerçekleşen alt kategorileri de kapsar
create or replace function budget_projection(p_budget uuid, p_periods int default 6, p_today date default current_date)
returns table (period_start date, period_end date,
               income numeric, fixed numeric, variable numeric,
               installments numeric, estimated_spending numeric, net numeric,
               planned_income numeric, planned_expense numeric, possible_net numeric)
language plpgsql stable as $$
declare b budgets; ps date; pe date; k int;
begin
  select * into b from budgets where id = p_budget;
  ps := (budget_period(b.period_start_day, p_today)).period_start;

  for k in 1..p_periods loop
    pe := (budget_period(b.period_start_day, ps)).period_end;
    period_start := ps; period_end := pe;

    select coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'income'), 0),
           coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'fixed_expense'), 0),
           coalesce(sum(coalesce(o.actual_amount, o.expected_amount)) filter (where ri.kind = 'variable_expense'), 0)
      into income, fixed, variable
      from recurring_occurrences o
      join recurring_items ri on ri.id = o.item_id and ri.deleted_at is null
      left join card_statements s on s.id = o.statement_id
     where o.budget_id = p_budget and o.status <> 'skipped'
       and coalesce(s.due_date, o.due_date) between ps and pe;

    select coalesce(sum(i.amount), 0) into installments
      from installments i
     where i.budget_id = p_budget and i.status <> 'cancelled'
       and i.due_date between ps and pe;

    -- tahmini harcama; planlı kalemden doğan işlemler kategori gerçekleşenine katılmaz (aşağıda ayrıca sayılır)
    select coalesce(sum(greatest(
             category_estimate(p_budget, c.id, ps, p_today),
             case when p_today between ps and pe then coalesce((
               select sum(case when t.kind = 'refund' then -t.amount_base else t.amount_base end)
                 from transactions t
                where t.category_id in (select x.id from categories x where x.id = c.id or x.parent_id = c.id)
                  and t.deleted_at is null and t.occurrence_id is null
                  and t.kind in ('expense', 'refund') and t.occurred_on between ps and pe
                  and not exists (select 1 from planned_items pi where pi.transaction_id = t.id)), 0)
             else 0 end)), 0)
      into estimated_spending
      from categories c
     where c.budget_id = p_budget and c.kind = 'expense' and c.parent_id is null
       and c.include_in_estimate and c.deleted_at is null;

    -- planlı kalemler: gerçekleşenler gerçek tutarla, beklenenler planlı tutarla; "belki"ler net'e girmez
    select coalesce(sum(coalesce(t.amount_base, p.amount)) filter (where p.kind = 'income' and (p.transaction_id is not null or p.certainty = 'expected')), 0),
           coalesce(sum(coalesce(t.amount_base, p.amount)) filter (where p.kind = 'expense' and (p.transaction_id is not null or p.certainty = 'expected')), 0),
           coalesce(sum(case p.kind when 'income' then p.amount else -p.amount end)
                    filter (where p.transaction_id is null and p.certainty = 'possible'), 0)
      into planned_income, planned_expense, possible_net
      from planned_items p
      left join transactions t on t.id = p.transaction_id
     where p.budget_id = p_budget and planned_effective_date(p) between ps and pe;

    net := income + planned_income - fixed - variable - installments - estimated_spending - planned_expense;
    return next;
    ps := pe + 1;
  end loop;
end $$;

notify pgrst, 'reload schema';
