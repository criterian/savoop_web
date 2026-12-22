-- Ortak kart limiti: aynı bankanın birden fazla kartı tek limiti kullanabilir.
-- Aynı limit_group değerini taşıyan kartların credit_limit alanı her zaman eşittir (tetikleyici yayar);
-- böylece yalnızca credit_limit okuyan / yazan eski istemciler de doğru çalışır.

alter table credit_cards add column limit_group uuid;
create index on credit_cards (limit_group) where limit_group is not null;

-- Bir kartta değişen limit, gruptaki diğer kartlara yazılır
create or replace function spread_card_limit() returns trigger
language plpgsql as $$
begin
  update credit_cards
     set credit_limit = new.credit_limit
   where limit_group = new.limit_group and budget_id = new.budget_id and account_id <> new.account_id
     and credit_limit is distinct from new.credit_limit;
  return null;
end $$;
create trigger credit_cards_spread_limit after update of credit_limit on credit_cards
  for each row when (new.limit_group is not null and new.credit_limit is distinct from old.credit_limit)
  execute function spread_card_limit();

-- Gruptan kart ayrılınca ya da silinince tek kalan kartın grubu kalkar (limiti kalır)
create or replace function drop_lone_card_limit() returns trigger
language plpgsql as $$
begin
  if (select count(*) from credit_cards where limit_group = old.limit_group and budget_id = old.budget_id) = 1 then
    update credit_cards set limit_group = null where limit_group = old.limit_group and budget_id = old.budget_id;
  end if;
  return null;
end $$;
create trigger credit_cards_lone_limit_update after update of limit_group on credit_cards
  for each row when (old.limit_group is not null and new.limit_group is distinct from old.limit_group)
  execute function drop_lone_card_limit();
create trigger credit_cards_lone_limit_delete after delete on credit_cards
  for each row when (old.limit_group is not null)
  execute function drop_lone_card_limit();

-- p_with: limiti paylaşılan kart; null ise kart kendi limitine döner.
-- p_limit boşsa ortak karttaki, o da boşsa bu karttaki limit kullanılır.
create or replace function share_card_limit(p_card uuid, p_with uuid default null, p_limit numeric default null)
returns void
language plpgsql as $$
declare c credit_cards; w credit_cards; g uuid;
begin
  select * into c from credit_cards where account_id = p_card;
  if not found then raise exception 'kart bulunamadı'; end if;
  if not can_edit_budget(c.budget_id) then raise exception 'bu bütçeye yazma yetkin yok'; end if;

  if p_with is null then
    update credit_cards set limit_group = null where account_id = p_card and limit_group is not null;
    return;
  end if;

  select * into w from credit_cards where account_id = p_with and budget_id = c.budget_id and account_id <> p_card;
  if not found then raise exception 'kart bulunamadı'; end if;
  g := coalesce(w.limit_group, gen_random_uuid());
  if w.limit_group is null then
    update credit_cards set limit_group = g where account_id = p_with;
  end if;
  update credit_cards set limit_group = g where account_id = p_card and limit_group is distinct from g;
  update credit_cards set credit_limit = coalesce(p_limit, w.credit_limit, c.credit_limit)
   where limit_group = g and budget_id = c.budget_id
     and credit_limit is distinct from coalesce(p_limit, w.credit_limit, c.credit_limit);
end $$;

-- Kartın limitinden düşen borç: kesilmiş ekstrelerin ödenmeyen kısmı + açık dönem ve sonrasındaki harcama,
-- devreden borç ve taksitlerin tamamı. Karta bağlı düzenli ödemeler günü gelince sayılır.
create or replace function card_debts(p_budget uuid, p_today date default current_date)
returns table (card_id uuid, debt numeric)
language sql stable as $$
  select a.id,
         coalesce(sum(case
           when t.statement_date <= p_today then case when s.status = 'paid' then 0 else t.remaining end
           else greatest(t.purchases + t.installments + t.carried + coalesce(oc.total, 0) - t.paid, 0) end), 0)
    from accounts a
    left join card_statements s on s.card_account_id = a.id
    left join v_statement_totals t on t.statement_id = s.id
    left join lateral (select sum(coalesce(o.actual_amount, o.expected_amount)) total from recurring_occurrences o
                        where o.statement_id = s.id and o.status <> 'skipped' and o.due_date <= p_today) oc on true
   where a.budget_id = p_budget and a.kind = 'credit_card' and a.deleted_at is null
   group by a.id
$$;
