import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyUnifiedTransfer, suggestAmount, validateUnifiedTransfer, type TransferTarget } from '../src/transfers.ts';

const targets = [
  { kind: 'account', id: 'a1', name: 'Vadesiz', detail: null, amount: 5000, due_date: null },
  { kind: 'account', id: 'a2', name: 'Cüzdan', detail: null, amount: 300, due_date: null },
  { kind: 'card', id: 'c1', name: 'Bonus', detail: null, amount: 4250.5, due_date: '2026-12-15' },
  { kind: 'loan', id: 'l1', name: 'İhtiyaç', detail: null, amount: 5281.37, due_date: '2026-12-15' },
  { kind: 'debt', id: 'd1', name: 'Ayşe', detail: null, amount: 1000, due_date: null },
] as TransferTarget[];

test('suggestAmount: kart, kredi, borçta önerilir; hesapta boş', () => {
  assert.equal(suggestAmount(targets[2]), '4250,5');
  assert.equal(suggestAmount(targets[0]), '');
});

test('validateUnifiedTransfer', () => {
  const base = emptyUnifiedTransfer('2026-12-01', 'a1');
  const same = validateUnifiedTransfer({ ...base, target: 'account:a1', amount: '100' }, targets);
  assert.ok(!same.ok && same.errors.target);
  const loan = validateUnifiedTransfer({ ...base, target: 'loan:l1' }, targets);
  assert.ok(loan.ok && loan.value.amount === null && loan.value.target.kind === 'loan');
  const card = validateUnifiedTransfer({ ...base, target: 'card:c1' }, targets);
  assert.ok(!card.ok && card.errors.amount);
  const debt = validateUnifiedTransfer({ ...base, target: 'debt:d1', amount: '1.500' }, targets);
  assert.ok(!debt.ok && debt.errors.amount);
  const ok = validateUnifiedTransfer({ ...base, target: 'account:a2', amount: '2.000' }, targets);
  assert.ok(ok.ok && ok.value.amount === 2000 && ok.value.date === '2026-12-01');
});
