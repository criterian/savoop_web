import './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  debtTotals, emptyLoanForm, impliedMonthlyRate, loanPayment, loanSummary, openDebts, remainingPrincipal, validateDebt, validateLoan,
  type DebtRow, type LoanRow,
} from '../src/loans.ts';

test('loanPayment: eşit taksit formülü', () => {
  // 100.000, aylık %3,99, 36 ay -> 3.990 / (1 − 1,0399^−36) ≈ 5.281,37
  assert.equal(loanPayment(100000, 0.0399, 36), 5281.37);
  assert.equal(loanPayment(1200, 0, 12), 100);
});

test('impliedMonthlyRate taksitten faizi geri bulur', () => {
  const r = impliedMonthlyRate(100000, 5281.37, 36);
  assert.ok(Math.abs(r - 0.0399) < 0.00001, String(r));
  assert.equal(impliedMonthlyRate(1200, 100, 12), 0);
});

test('remainingPrincipal: son taksitten sonra sıfır', () => {
  const p = loanPayment(100000, 0.0399, 36);
  assert.ok(remainingPrincipal(100000, 0.0399, p, 36) < 1);
  assert.ok(remainingPrincipal(100000, 0.0399, p, 12) > 70000);
  assert.equal(remainingPrincipal(1200, 0, 100, 3), 900);
});

test('loanSummary', () => {
  const l = { principal: 100000, monthly_rate: null, payment: 5281.37, term_count: 36, paid_count: 12, closed_on: null } as LoanRow;
  const s = loanSummary(l);
  assert.equal(s.remainingCount, 24);
  assert.ok(s.rateIsImplied && Math.abs(s.rate - 0.0399) < 0.00001);
  assert.equal(s.totalInterest, 90129.32);
  assert.equal(s.remainingPayments, 126752.88);
});

test('validateLoan: taksit ya da faiz gerekir; faizden taksit hesaplanır', () => {
  const base = { ...emptyLoanForm('2026-12-01'), principal: '100.000', term: '36' };
  const bad = validateLoan(base, 'İhtiyaç kredisi');
  assert.ok(!bad.ok && bad.errors.payment);
  const fromRate = validateLoan({ ...base, rate: '3,99' }, 'İhtiyaç kredisi');
  assert.ok(fromRate.ok && fromRate.value.payment === 5281.37 && fromRate.value.rate === 0.0399 && fromRate.value.name === 'İhtiyaç kredisi');
  const fromPayment = validateLoan({ ...base, payment: '4.500' });
  assert.ok(fromPayment.ok && fromPayment.value.payment === 4500 && fromPayment.value.rate === null);
});

test('borç/alacak doğrulama ve toplamlar', () => {
  const r = validateDebt({ direction: 'lent', person: 'Ahmet', amount: '5.000', issuedOn: '01.12.2026', issuedTime: '', dueDate: '', accountId: null, note: '', currency: 'USD' });
  assert.ok(r.ok && r.value.dueDate === null && r.value.amount === 5000 && r.value.currency === 'USD');
  const rows = [
    { direction: 'lent', remaining: 3000 }, { direction: 'borrowed', remaining: 1000 }, { direction: 'lent', remaining: 0 },
    { direction: 'lent', remaining: 500, exclude_from_stats: true },
  ] as DebtRow[];
  assert.deepEqual(debtTotals(rows), { receivable: 3000, payable: 1000 });
});

test('openDebts: kapananlar gelmez; vadesi yakın olan başta, vadesizler büyükten küçüğe', () => {
  const row = (id: string, remaining: number, due_date: string | null = null, remaining_base: number | null = remaining) => ({ id, remaining, due_date, remaining_base }) as DebtRow;
  const rows = [row('küçük', 100), row('usd', 50, null, 2000), row('kapalı', 0, '2026-01-01'), row('şubat', 10, '2027-02-01'), row('ocak', 5, '2027-01-01')];
  assert.deepEqual(openDebts(rows).map((d) => d.id), ['ocak', 'şubat', 'usd', 'küçük']);
});
