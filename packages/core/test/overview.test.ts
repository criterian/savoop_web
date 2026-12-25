import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { CardSummary, UpcomingRow } from '../src/api.ts';
import type { InstallmentRow, OccurrenceRow, StatementRow } from '../src/entries.ts';
import type { LoanRow } from '../src/loans.ts';
import { buildAgenda, cardSnapshots, loanSnapshots, openInstallments } from '../src/overview.ts';

const today = '2026-12-24';
const up = (due_date: string, kind: UpcomingRow['kind'], title: string, amount: number | null, over: Partial<UpcomingRow> = {}): UpcomingRow =>
  ({ due_date, kind, title, account_name: null, amount, original_due_date: null, is_estimate: false, ...over });
const occ = (due_date: string, kind: OccurrenceRow['kind'], name: string, on_card: boolean, phase: OccurrenceRow['phase'], amount = 100): OccurrenceRow =>
  ({ id: `${name}-${due_date}`, item_id: name, kind, name, account_name: null, on_card, due_date, expected_amount: amount, actual_amount: null, estimate_method: 'fixed', phase });
const st = (card: string, due_date: string, remaining: number, phase: StatementRow['phase'] = 'open'): StatementRow =>
  ({ id: `${card}-${due_date}`, card_account_id: card, card_name: card, statement_date: due_date, due_date, original_due_date: due_date, total: remaining, min_payment: 0, paid: 0, remaining, phase });

test('takvim: günler doğru gruba düşer, 7. gün haftaya dahil', () => {
  const g = buildAgenda([
    up('2026-12-20', 'card_due', 'Eski', 50), up(today, 'fixed_expense', 'Kira', 10.1), up('2026-12-31', 'planned', 'Lastik', 20.2),
    up('2027-01-01', 'card_statement', 'Enpara', 999), up('2027-01-04', 'card_due', 'Opet', 30),
  ], [], [], today);
  assert.deepEqual(g.map((x) => [x.key, x.items.map((i) => i.title), x.out]), [
    ['overdue', ['Eski'], 50], ['today', ['Kira'], 10.1], ['week', ['Lastik'], 20.2], ['later', ['Enpara', 'Opet'], 30],
  ]);
});

test('takvim: hiç kayıt yokken yalnızca boş "bugün" döner', () => {
  assert.deepEqual(buildAgenda([], [], [], today), [{ key: 'today', items: [], out: 0 }]);
});

test('takvim: karttan çekilenler ve gelir görünür ama ödenecek toplama girmez', () => {
  const g = buildAgenda([up(today, 'variable_expense', 'Su', 40)], [], [
    occ(today, 'fixed_expense', 'Youtube', true, 'due'), occ(today, 'variable_expense', 'Su', false, 'due', 40), occ('2026-12-28', 'income', 'Ek Ders', false, 'due'),
    occ('2026-12-10', 'fixed_expense', 'Netflix', true, 'overdue'), occ('2026-12-15', 'income', 'Maaş', false, 'skipped'),
    occ('2026-12-16', 'income', 'Kira geliri', false, 'overdue'), occ('2027-01-27', 'fixed_expense', 'iCloud', true, 'upcoming'),
  ], today);
  assert.deepEqual(g.map((x) => [x.key, x.items.map((i) => `${i.title}:${i.kind}:${i.flow}`), x.out]), [
    ['overdue', ['Kira geliri:income:in'], 0],
    ['today', ['Su:variable_expense:out', 'Youtube:card_charge:none'], 40],
    ['week', ['Ek Ders:income:in'], 0],
  ]);
  assert.equal(g[1]!.items[0]!.occurrence?.name, 'Su');
});

test('takvim: son ödeme satırı ödenecek ekstresine bağlanır, kayan gün işaretlenir', () => {
  const g = buildAgenda([up('2027-01-04', 'card_due', 'Opet', 30, { original_due_date: '2027-01-02' })], [st('Opet', '2027-01-04', 30, 'due')], [], today);
  const item = g[1]!.items[0]!;
  assert.equal(item.statement?.id, 'Opet-2027-01-04');
  assert.equal(item.shiftedFrom, '2027-01-02');
});

test('takvim: ödenenler gününde kalır, günü geçenler dönem başından beri ayrı grupta; hiçbiri ödenecek toplama girmez', () => {
  const paid = (card: string, due: string, n: number) => ({ ...st(card, due, 0, 'paid'), statement_date: '2026-12-04', total: 0, paid: n });
  const g = buildAgenda([up(today, 'fixed_expense', 'Kira', 10)], [paid('Eski', '2026-12-14', 1), paid('TEB', '2026-12-23', 13261), paid('Opet', '2027-01-04', 30)], [
    occ('2026-12-15', 'income', 'Maaş', false, 'done'), occ(today, 'variable_expense', 'Su', false, 'done'), occ('2026-12-20', 'fixed_expense', 'Netflix', true, 'done'),
    occ('2026-12-28', 'fixed_expense', 'Claude', true, 'done'), occ('2026-12-10', 'fixed_expense', 'Aidat', false, 'done'),
  ], today, '2026-12-15');
  assert.deepEqual(g.map((x) => [x.key, x.items.map((i) => `${i.title}:${i.kind}:${i.amount}:${i.paid}`), x.out]), [
    ['today', ['Kira:fixed_expense:10:false', 'Su:variable_expense:100:true'], 10],
    ['week', ['Claude:card_charge:100:false'], 0],
    ['later', ['Opet:card_due:30:true'], 0],
    ['paid', ['TEB:card_due:13261:true', 'Netflix:card_charge:100:true', 'Maaş:income:100:true'], 0],
  ]);
});

test('takvim: kesilmeden yapılan kart ödemesi ödendiği günde görünür, ödenmiş satırı olan ekstrenin ödemesi yinelenmez', () => {
  const pay = (id: string, occurred_on: string, card_id: string, statement_id: string, amount: number) => ({ id, occurred_on, card_id, statement_id, amount });
  const g = buildAgenda([], [
    { ...st('teb', '2027-01-10', 0, 'paid'), statement_date: '2026-12-31', paid: 500 }, { ...st('opet', '2027-01-04', 0, 'paid'), statement_date: '2026-12-23', paid: 30 },
  ], [], today, '2026-12-15', [
    pay('1', today, 'teb', 'teb-2027-01-10', 500), pay('2', today, 'opet', 'opet-2027-01-04', 30), pay('3', '2026-12-16', 'opet', 'uzak', 7), pay('4', '2026-12-14', 'opet', 'uzak', 8),
  ], [{ id: 'teb', name: 'TEB' }, { id: 'opet', name: 'Opet' }]);
  assert.deepEqual(g.map((x) => [x.key, x.items.map((i) => `${i.title}:${i.kind}:${i.amount}:${i.paid}`), x.out]), [
    ['today', ['TEB:card_payment:500:true'], 0], ['later', ['opet:card_due:30:true'], 0], ['paid', ['Opet:card_payment:7:true'], 0],
  ]);
});

test('takvim: minimumu ödenen ekstre ödenmiş sayılır, kalanı satırda durur; eksik ödenen ödenecekte kalır', () => {
  const part = (card: string, due: string, paid: number, phase: StatementRow['phase'] = 'due') => ({ ...st(card, due, 60, phase), total: 60 + paid, min_payment: 40, paid });
  const g = buildAgenda([up(today, 'card_due', 'Maximum', 60), up(today, 'card_due', 'Eksik', 60), up('2026-12-20', 'card_due', 'Geçen', 60), up('2026-12-05', 'card_due', 'Eski', 60)],
    [part('Maximum', today, 40), part('Eksik', today, 39), part('Geçen', '2026-12-20', 45, 'overdue'), part('Eski', '2026-12-05', 45, 'overdue')], [], today, '2026-12-15');
  assert.deepEqual(g.map((x) => [x.key, x.items.map((i) => `${i.title}:${i.amount}:${i.left}:${i.paid}`), x.out]), [
    ['today', ['Maximum:40:60:true', 'Eksik:60:null:false'], 60], ['paid', ['Geçen:45:60:true'], 0],
  ]);
  assert.equal(g[0]!.items[0]!.statement?.id, `Maximum-${today}`);
});

test('kart özeti: en yakın son ödeme başta, ödenmiş ekstre atlanır', () => {
  const card = (id: string): CardSummary => ({ id, name: id, last4: null, credit_limit: 1000, limit_group: null, due_day: 1, statement_day: null, min_payment_rate: null });
  const debt = (n: number) => ({ debt: n, installments: 0, entered: null, enteredOn: null, included: 0 });
  const r = cardSnapshots([card('boş'), card('geç'), card('erken')], { geç: debt(300), erken: debt(200) },
    [st('geç', '2027-02-04', 100), st('erken', '2026-12-24', 0, 'paid'), st('erken', '2027-01-25', 220), st('geç', '2027-01-28', 200)],
    [up('2027-01-25', 'card_due', 'erken', 220)]);
  assert.deepEqual(r.map((x) => [x.card.id, x.next?.due_date ?? null, x.debt, x.remaining, x.nextEstimate]), [
    ['erken', '2027-01-25', 200, 800, false], ['geç', '2027-01-28', 300, 700, true], ['boş', null, 0, 1000, false],
  ]);
});

test('kredi özeti: süren krediler en yakın taksit başta, dövizli kredi TL toplanır', () => {
  const loan = (id: string, over: Partial<LoanRow>): LoanRow => ({
    id, name: id, lender: null, kind: 'consumer', principal: 1200, monthly_rate: 0, term_count: 12, payment: 100, first_due: '2026-08-17', paid_count: 2,
    next_due: '2027-01-18', account_id: null, account_name: null, closed_on: null, currency: 'TRY', fx_rate: 1, ...over,
  });
  const r = loanSnapshots([
    loan('geç', {}), loan('erken', { next_due: '2027-01-15', currency: 'USD', fx_rate: 50, paid_count: 0 }),
    loan('kapandı', { closed_on: '2026-12-01' }), loan('bitti', { paid_count: 12, next_due: null }),
  ]);
  assert.deepEqual(r.rows.map((x) => [x.loan.id, x.summary.remainingPrincipal]), [['erken', 1200], ['geç', 1000]]);
  assert.equal(r.total, 61000);
});

test('taksit özeti: biten ve iptal edilen planlar girmez', () => {
  const plan = (id: string, next_due: string | null, remaining_amount: number, status: InstallmentRow['status'] = 'active') =>
    ({ id, next_due, remaining_amount, status }) as InstallmentRow;
  const r = openInstallments([plan('b', '2027-02-17', 650.1), plan('a', '2027-01-20', 1298.74), plan('bitti', null, 0, 'completed'), plan('iptal', '2027-01-01', 50, 'cancelled')]);
  assert.deepEqual(r.rows.map((x) => x.id), ['a', 'b']);
  assert.equal(r.total, 1948.84);
});
