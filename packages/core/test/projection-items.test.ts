import { test } from 'node:test';
import assert from 'node:assert/strict';

import { trI18n } from './i18n-setup.ts';
import { loadBreakdown, projectionItemNote, projectionLoad, type ProjectionItem, type ProjectionRow } from '../src/api.ts';

const item = (part: ProjectionItem['part'], detail: ProjectionItem['detail']): ProjectionItem =>
  ({ period_start: '2027-01-15', part, title: 'x', detail, due_date: '2027-01-18', amount: 1 });
const note = (i: ProjectionItem) => projectionItemNote(i, trI18n.t, (d) => trI18n.f.shortDate(d), (n) => trI18n.f.money(n));

test('projeksiyon kalemi: taksit, ekstre ve tahmin açıklaması', () => {
  assert.equal(note(item('installments', { card: 'Bonus Kart', seq: 1, count: 2 })), 'Bonus Kart · 1/2. taksit');
  assert.match(note(item('card_debt', { statementDate: '2026-12-07', manual: true, overdue: false })), /kesimli ekstre · girdiğin borç dahil$/);
  assert.match(note(item('estimated_spending', { estimate: 0, spent: 150 })), /^tahmin .* · bu dönem harcanan /);
  assert.equal(note(item('variable', { card: 'Maximiles', estimated: true })), 'Maximiles ekstresiyle · tahmini tutar');
  assert.equal(note(item('income', {})), '');
});

test('projeksiyon kalemi: ödenen ekstre, kredi taksiti ve gelen maaş işaretlenir', () => {
  assert.match(note({ ...item('card_debt', { paid: 100 }), amount: 100 }), /ödendi$/);
  assert.match(note({ ...item('card_debt', { paid: 40 }), amount: 100 }), /40,00.* ödendi$/);
  assert.equal(note(item('card_debt', { paid: 0 })), '');
  assert.equal(note(item('fixed', { paid: true })), 'ödendi');
  assert.equal(note(item('income', { paid: true })), 'geldi');
});

const row = (o: Partial<ProjectionRow>): ProjectionRow => ({
  period_start: '2027-01-15', period_end: '2027-02-14', income: 0, fixed: 0, variable: 0, installments: 0, card_debt: 0,
  estimated_spending: 0, net: 0, planned_income: 0, planned_expense: 0, possible_net: 0, ...o,
});
const fixed = (amount: number, group?: string, period_start = '2027-01-15'): ProjectionItem =>
  ({ ...item('fixed', group ? { group } : {}), amount, period_start });

test('yük dökümü: kredi ve abonelik sabit giderden ayrılır, sütun toplamı yüke eşit', () => {
  const rows = [row({ fixed: 100.3, card_debt: 50 }), row({ period_start: '2027-02-15', fixed: 80, installments: 20 })];
  const lines = loadBreakdown(rows, [fixed(70.1, 'loan'), fixed(20.2, 'subscription'), fixed(10), fixed(80, 'loan', '2027-02-15')]);
  assert.deepEqual(lines.map((l) => [l.key, ...l.amounts]), [
    ['loans', 70.1, 80], ['subscriptions', 20.2, 0], ['fixed', 10, 0], ['bills', 0, 0], ['installments', 0, 20], ['cardDebt', 50, 0],
  ]);
  rows.forEach((r, i) => assert.equal(Math.round(lines.reduce((n, l) => n + l.amounts[i], 0) * 100), Math.round(projectionLoad(r) * 100)));
});

test('yük dökümü: sunucu türü göndermiyorsa hepsi sabit giderde kalır, 0 TL kredi satırı çıkmaz', () => {
  for (const items of [null, [fixed(100)]]) {
    assert.deepEqual(loadBreakdown([row({ fixed: 100 })], items).map((l) => [l.key, ...l.amounts]),
      [['fixed', 100], ['bills', 0], ['installments', 0], ['cardDebt', 0]]);
  }
});
