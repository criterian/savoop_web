-- Erken ödenen ekstreye sonradan harcama, taksit ya da düzenli ödeme yazılınca ekstre "ödendi" kalıyor,
-- yeni borç yaklaşan ödemelerde ve ödenecek kartlarda görünmüyordu. Ödemesi olan ekstrenin durumu artık her değişiklikte yeniden belirlenir.
create function refresh_paid_statement() returns trigger language plpgsql as $$
declare v_id uuid;
begin
  for v_id in
    select s.id from card_statements s
     where s.status in ('paid', 'partially_paid')
       and s.id in (case when tg_op <> 'INSERT' then old.statement_id end, case when tg_op <> 'DELETE' then new.statement_id end)
  loop
    perform refresh_statement_status(v_id);
  end loop;
  return null;
end $$;

create trigger transactions_statement_status after insert or delete or update of statement_id, amount, amount_base, kind, deleted_at, occurrence_id, occurred_on, account_id
  on transactions for each row execute function refresh_paid_statement();
create trigger installments_statement_status after insert or delete or update of statement_id, amount, status
  on installments for each row execute function refresh_paid_statement();
create trigger occurrences_statement_status after insert or delete or update of statement_id, expected_amount, actual_amount, status
  on recurring_occurrences for each row execute function refresh_paid_statement();

-- Bugüne kadar böyle kalmış ekstreler
select refresh_statement_status(s.id)
  from card_statements s join v_statement_totals t on t.statement_id = s.id
 where s.status = 'paid' and t.paid > 0 and t.remaining > 0.005;

notify pgrst, 'reload schema';
