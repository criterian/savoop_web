import { enI18n, trI18n } from './i18n-setup.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  budgetPeriod, cardCycleForDate, effectiveMinPaymentRate, nextBusinessDay, splitInstallments,
} from '../src/index.ts';

// Tam gün tatiller (seed.sql ile aynı örnekler)
const tr = new Set(['2027-01-01', '2027-03-09', '2027-03-10', '2027-03-11', '2027-05-16', '2027-05-17', '2027-05-18', '2027-05-19']);

test('son ödeme kaydırma', () => {
  assert.equal(nextBusinessDay('2026-12-12', tr), '2026-12-14');
  assert.equal(nextBusinessDay('2027-01-01', tr), '2027-01-04');
  assert.equal(nextBusinessDay('2027-03-08', tr), '2027-03-08'); // arife kaymaz
  assert.equal(nextBusinessDay('2027-03-09', tr), '2027-03-12');
  assert.equal(nextBusinessDay('2027-05-15', tr), '2027-05-20');
});

test('bütçe dönemi', () => {
  assert.deepEqual(budgetPeriod(15, '2026-11-30'), { start: '2026-11-15', end: '2026-12-14' });
  assert.equal(budgetPeriod(15, '2026-11-10').start, '2026-10-15');
  assert.deepEqual(budgetPeriod(31, '2027-02-10'), { start: '2027-01-31', end: '2027-02-27' });
});

test('kart döngüleri', () => {
  const maas = { dueDay: 12 };
  let c = cardCycleForDate(maas, '2026-11-28', tr);
  assert.deepEqual([c.statementDate, c.originalDueDate, c.dueDate], ['2026-12-02', '2026-12-12', '2026-12-14']);
  assert.equal(cardCycleForDate(maas, '2026-12-02', tr).statementDate, '2026-12-02');
  c = cardCycleForDate(maas, '2026-12-03', tr);
  assert.deepEqual([c.statementDate, c.dueDate], ['2027-01-02', '2027-01-12']);
  c = cardCycleForDate(maas, '2026-11-28', tr, 2);
  assert.deepEqual([c.statementDate, c.dueDate], ['2027-02-02', '2027-02-12']);

  c = cardCycleForDate({ dueDay: 1, statementDay: 22 }, '2026-12-10', tr);
  assert.deepEqual([c.statementDate, c.dueDate, c.periodStart], ['2026-12-22', '2027-01-04', '2026-11-23']);

  c = cardCycleForDate({ dueDay: 25 }, '2026-12-01', tr);
  assert.deepEqual([c.statementDate, c.dueDate], ['2026-12-15', '2026-12-25']);
});

test('taksit bölme ve asgari ödeme', () => {
  assert.deepEqual(splitInstallments(1000, 3), [333.34, 333.33, 333.33]);
  assert.equal(splitInstallments(22050, 9).reduce((a, b) => a + b, 0), 22050);
  assert.equal(effectiveMinPaymentRate(null, null, null), 0.4);
  assert.equal(effectiveMinPaymentRate(null, 0.25, 0.4), 0.25);
  assert.equal(effectiveMinPaymentRate(0.3, 0.25, 0.4), 0.3);
});

test('biçimlendirme', async () => {
  const { money, shiftNote, todayISO } = await import('../src/index.ts');
  assert.equal(money(17705), '17.705 ₺');
  assert.equal(shiftNote('2026-12-12', '2026-12-14'), '12 Ara Cumartesi → 14 Ara Pazartesi');
  assert.equal(todayISO(new Date(2026, 10, 30, 23, 30)), '2026-11-30');
});
