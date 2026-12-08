import { enI18n, trI18n } from './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { monthlyEquivalent } from '../src/entries.ts';
import { emptyPlannedForm, plannedTotals, validatePlanned, type PlannedRow } from '../src/planned.ts';

test('validatePlanned', () => {
  const bad = validatePlanned(emptyPlannedForm());
  assert.ok(!bad.ok && bad.errors.name && bad.errors.amount && bad.errors.dueDate);
  const ok = validatePlanned({ ...emptyPlannedForm('income'), name: ' Prim ', amount: '10.000', dueDate: '20.12.2026', certainty: 'possible' });
  assert.ok(ok.ok && ok.value.name === 'Prim' && ok.value.amount === 10000 && ok.value.dueDate === '2026-12-20' && ok.value.certainty === 'possible');
});

test('plannedTotals gerçekleşenleri saymaz', () => {
  const rows = [
    { kind: 'expense', certainty: 'expected', amount: 3000, transaction_id: null },
    { kind: 'expense', certainty: 'possible', amount: 8000, transaction_id: null },
    { kind: 'income', certainty: 'expected', amount: 10000, transaction_id: null },
    { kind: 'expense', certainty: 'expected', amount: 500, transaction_id: 'x' },
  ] as PlannedRow[];
  assert.deepEqual(plannedTotals(rows), { expectedExpense: 3000, expectedIncome: 10000, possibleExpense: 8000, possibleIncome: 0 });
});

test('monthlyEquivalent', () => {
  assert.equal(monthlyEquivalent(12000, 12), 1000);
  assert.equal(monthlyEquivalent(1000, 3), 333.33);
});
