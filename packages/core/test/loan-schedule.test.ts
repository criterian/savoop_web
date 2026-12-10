import { test } from 'node:test';
import assert from 'node:assert/strict';
import './i18n-setup.ts';

import {
  amortize, buildSchedule, emptyLoanForm, formSchedule, loanPayment, loanSummary, scheduleDates, scheduleRate, validateLoan, type LoanRow,
} from '../src/loans.ts';

const sum = (a: number[]) => Math.round(a.reduce((x, y) => x + y, 0) * 100) / 100;

test('plan: eşit taksitli, son taksit kuruşları kapatır', () => {
  const rows = buildSchedule({ principal: 90000, rate: 0.0379, term: 12, plan: 'annuity' });
  assert.equal(rows.length, 12);
  assert.equal(rows[0].amount, loanPayment(90000, 0.0379, 12));
  assert.equal(rows[11].balance, 0);
  assert.equal(sum(rows.map((r) => r.principal)), 90000);
  assert.ok(Math.abs(rows[11].amount - rows[0].amount) < 0.1);
});

test('plan: eşit anaparalı taksit her ay azalır', () => {
  const rows = buildSchedule({ principal: 120000, rate: 0.03, term: 12, plan: 'equal_principal' });
  assert.equal(rows[0].principal, 10000);
  assert.equal(rows[0].amount, 13600); // 10.000 + 120.000 × %3
  assert.equal(rows[11].amount, 10300); // 10.000 + 10.000 × %3
  for (let i = 1; i < 12; i++) assert.ok(rows[i].amount < rows[i - 1].amount);
  assert.equal(rows[11].balance, 0);
});

test('plan: artan ve azalan taksitli', () => {
  const up = buildSchedule({ principal: 1_000_000, rate: 0.025, term: 36, plan: 'step', stepRate: 0.1, stepEvery: 12 });
  assert.ok(Math.abs(up[12].amount / up[11].amount - 1.1) < 0.001);
  assert.equal(up[0].amount, up[11].amount);
  assert.equal(up[35].balance, 0);
  const down = buildSchedule({ principal: 1_000_000, rate: 0.025, term: 24, plan: 'step', stepRate: -0.05, stepEvery: 6 });
  assert.ok(down[6].amount < down[5].amount);
  assert.equal(down[23].balance, 0);
  // bugünkü değerler anaparaya eşit: oran geri bulunur
  assert.ok(Math.abs(scheduleRate(1_000_000, up.map((r) => r.amount)) - 0.025) < 1e-4);
});

test('plan: tarihler ayın son gününe sabitlenir', () => {
  assert.deepEqual(scheduleDates('2027-01-31', 3), ['2027-01-31', '2027-02-28', '2027-03-31']);
});

test('form: azalan planda faiz zorunlu, elle düzeltme özel plan olur', () => {
  const base = { ...emptyLoanForm('2026-12-10'), principal: '120.000', term: '12', firstDue: '10.01.2027' };
  const noRate = validateLoan({ ...base, plan: 'equal_principal' });
  assert.equal(!noRate.ok && noRate.errors.rate?.key, 'validation.loanRateRequired');
  const ok = validateLoan({ ...base, plan: 'equal_principal', rate: '3' });
  assert.ok(ok.ok && ok.value.plan === 'equal_principal' && ok.value.schedule?.length === 12 && ok.value.payment === 13600);
  const plain = validateLoan({ ...base, payment: '11.000' });
  assert.ok(plain.ok && plain.value.schedule === null && plain.value.plan === 'annuity');
  const gen = formSchedule({ ...base, plan: 'equal_principal', rate: '3' })!;
  const amounts = gen.rows.map((r) => String(r.amount).replace('.', ','));
  amounts[0] = '15.000';
  const custom = validateLoan({ ...base, plan: 'equal_principal', rate: '3', customAmounts: amounts });
  assert.ok(custom.ok && custom.value.plan === 'custom' && custom.value.schedule![0].amount === 15000);
  const bad = validateLoan({ ...base, customAmounts: ['x', ...amounts.slice(1)] });
  assert.equal(!bad.ok && bad.errors.customAmounts?.key, 'validation.scheduleAmounts');
});

test('özet: planlı kredide kalan anapara ve sıradaki taksit tablodan', () => {
  const schedule = amortize(120000, 0.03, buildSchedule({ principal: 120000, rate: 0.03, term: 12, plan: 'equal_principal' }).map((r) => r.amount));
  const l: LoanRow = {
    id: 'x', name: 'K', lender: null, kind: 'consumer', principal: 120000, monthly_rate: 0.03, term_count: 12, payment: 13600,
    first_due: '2026-10-10', paid_count: 3, next_due: '2027-01-10', account_id: null, account_name: null, closed_on: null,
    currency: 'TRY', fx_rate: 1, plan_type: 'equal_principal', schedule,
  };
  const s = loanSummary(l);
  assert.equal(s.remainingPrincipal, 90000);
  assert.equal(s.nextPayment, 12700); // 10.000 + 90.000 × %3
  assert.equal(s.firstPayment, 13600);
  assert.equal(s.lastPayment, 10300);
  assert.equal(s.remainingPayments, sum(schedule.slice(3).map((r) => r.amount)));
});
