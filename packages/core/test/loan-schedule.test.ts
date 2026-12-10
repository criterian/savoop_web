import { test } from 'node:test';
import assert from 'node:assert/strict';
import './i18n-setup.ts';

import {
  amortize, buildSchedule, emptyLoanForm, fillDown, filledCount, loanFormFrom, parseBankSchedule, resizeAmounts, formSchedule, loanPayment, loanSummary, scheduleDates, scheduleRate, validateLoan, type LoanRow,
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

test('plan: ödemesiz dönemde yalnız faiz, sonra eşit taksit', () => {
  const rows = buildSchedule({ principal: 100000, rate: 0.03, term: 12, plan: 'annuity', graceMonths: 3, graceKind: 'interest_only' });
  assert.equal(rows.length, 12);
  assert.deepEqual(rows.slice(0, 3).map((r) => r.amount), [3000, 3000, 3000]);
  assert.equal(rows[2].balance, 100000);
  assert.equal(rows[3].amount, loanPayment(100000, 0.03, 9));
  assert.equal(rows[11].balance, 0);
});

test('plan: faizi anaparaya eklenen ödemesiz dönem', () => {
  const rows = buildSchedule({ principal: 100000, rate: 0.03, term: 12, plan: 'annuity', graceMonths: 2, graceKind: 'capitalized' });
  assert.equal(rows[0].amount, loanPayment(106090, 0.03, 12));
  assert.equal(rows[11].balance, 0);
  assert.equal(sum(rows.map((r) => r.principal)), 106090);
});

test('plan: son taksitte balon ödeme', () => {
  const rows = buildSchedule({ principal: 500000, rate: 0.025, term: 24, plan: 'annuity', balloon: 200000 });
  assert.ok(rows[23].amount > 200000);
  assert.ok(Math.abs(rows[23].amount - rows[0].amount - 200000) < 1);
  assert.equal(rows[23].balance, 0);
  const ep = buildSchedule({ principal: 120000, rate: 0.02, term: 12, plan: 'equal_principal', balloon: 60000 });
  assert.equal(ep[0].principal, 5000);
  assert.equal(ep[11].balance, 0);
});

test('form: ödemesiz dönem ve balon doğrulanır, eşit taksitli de plan olur', () => {
  const base = { ...emptyLoanForm('2026-12-10'), principal: '100.000', term: '12', firstDue: '10.01.2027' };
  const noRate = validateLoan({ ...base, payment: '9.000', graceMonths: '3' });
  assert.equal(!noRate.ok && noRate.errors.rate?.key, 'validation.loanRateRequired');
  const long = validateLoan({ ...base, rate: '3', graceMonths: '12' });
  assert.equal(!long.ok && long.errors.graceMonths?.key, 'validation.grace');
  const big = validateLoan({ ...base, rate: '3', balloon: '100.000' });
  assert.equal(!big.ok && big.errors.balloon?.key, 'validation.balloon');
  const ok = validateLoan({ ...base, rate: '3', graceMonths: '3', balloon: '20.000' });
  assert.ok(ok.ok && ok.value.plan === 'annuity' && ok.value.schedule?.length === 12 && ok.value.graceMonths === 3 && ok.value.graceKind === 'interest_only' && ok.value.balloon === 20000);
  assert.equal(ok.ok && ok.value.payment, 3000);
});

test('banka planı: Türkçe tablo, taksit sütunu toplamdan bulunur', () => {
  const text = `Taksit No\tVade Tarihi\tTaksit Tutarı\tAnapara\tFaiz\tKKDF\tBSMV\tKalan Anapara
1\t10.01.2027\t10.112,52\t6.700,00\t2.842,88\t284,82\t284,82\t83.300,00
2\t10.02.2027\t10.112,52\t6.954,00\t2.634,82\t261,85\t261,85\t76.346,00
3\t10.03.2027\t10.112,52\t7.218,00\t2.411,44\t241,54\t241,54\t69.128,00`;
  const r = parseBankSchedule(text);
  assert.deepEqual(r.amounts, [10112.52, 10112.52, 10112.52]);
  assert.equal(r.firstDue, '2027-01-10');
});

test('banka planı: İngilizce biçim ve yalnız tutar sütunu', () => {
  assert.deepEqual(parseBankSchedule('1  01/15/2027? no\n12,500.00\n12,250.50\n0.00').amounts, [12500, 12250.5, 0]);
  const r = parseBankSchedule('1 15/01/2027 1.250,00\n2 15/02/2027 1.240,00');
  assert.deepEqual(r.amounts, [1250, 1240]);
  assert.equal(r.firstDue, '2027-01-15');
});

test('tabloya girilen plan: boş satır hata, faiz gerekmez, satırlar vadeyle uzar', () => {
  assert.deepEqual(resizeAmounts(['1', '2'], 4), ['1', '2', '', '']);
  assert.deepEqual(resizeAmounts(['1', '2', '3'], 2), ['1', '2']);
  assert.deepEqual(fillDown(['9.000', '', '1', ''], 0), ['9.000', '9.000', '9.000', '9.000']);
  assert.equal(filledCount(['9.000', '', '0']), 2);
  const base = { ...emptyLoanForm('2026-12-10'), plan: 'custom' as const, principal: '50.000', term: '6', firstDue: '10.01.2027' };
  const empty = validateLoan({ ...base, customAmounts: resizeAmounts(['9.000'], 6) });
  assert.equal(!empty.ok && empty.errors.customAmounts?.key, 'validation.scheduleAmounts');
  assert.equal(!empty.ok && empty.errors.rate, undefined);
  const ok = validateLoan({ ...base, balloon: '99', graceMonths: '2', customAmounts: ['9.000', '9.000', '9.000', '8.000', '8.000', '8.000'] });
  assert.ok(ok.ok && ok.value.plan === 'custom' && ok.value.payment === 9000 && ok.value.balloon === null && ok.value.graceMonths === null);
  assert.ok(ok.ok && Math.abs(ok.value.schedule![5].balance) < 0.05);
  const row = { id: 'x', name: 'K', lender: null, kind: 'consumer' as const, principal: 50000, monthly_rate: null, term_count: 6, payment: 9000,
    first_due: '2027-01-10', paid_count: 0, next_due: null, account_id: null, account_name: null, closed_on: null, currency: 'TRY', fx_rate: 1,
    plan_type: 'custom' as const, schedule: ok.ok ? ok.value.schedule : null };
  const back = loanFormFrom(row);
  assert.equal(back.plan, 'custom');
  assert.equal(back.customAmounts?.length, 6);
});
