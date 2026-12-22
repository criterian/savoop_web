import { test } from 'node:test';
import assert from 'node:assert/strict';

import { trI18n } from './i18n-setup.ts';
import { projectionItemNote, type ProjectionItem } from '../src/api.ts';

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
