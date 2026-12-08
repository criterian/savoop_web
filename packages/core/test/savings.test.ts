import { enI18n, trI18n } from './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { LoanRow } from '../src/loans.ts';
import {
  applyRate, depositInterest, emptyDepositForm, emptyGoalForm, emptyHoldingForm, holdingGain, holdingValue, netWorthFrom, netWorthSides, parseDecimal,
  validateDeposit, validateGoal, validateHolding, type HoldingRow,
} from '../src/savings.ts';

test('parseDecimal: 6 ondalığa kadar', () => {
  assert.equal(parseDecimal('12,5'), 12.5);
  assert.equal(parseDecimal('0,001234'), 0.001234);
  assert.equal(parseDecimal('1.250,75'), 1250.75);
  assert.equal(parseDecimal('abc'), null);
});

test('depositInterest: SQL ile aynı formül', () => {
  assert.equal(depositInterest(10000, 0.45, '2026-12-01', '2027-01-02', 0.15), Math.round(10000 * 0.45 * 32 / 365 * 0.85 * 100) / 100);
  assert.equal(depositInterest(10000, 0.45, '2026-12-01', '2026-12-01'), 0);
});

test('validateDeposit', () => {
  const bad = validateDeposit({ ...emptyDepositForm('2026-12-01'), amount: '10.000', rate: '45', end: '01.11.2026' });
  assert.ok(!bad.ok && bad.errors.end);
  const ok = validateDeposit({ ...emptyDepositForm('2026-12-01'), amount: '10.000', rate: '45', end: '02.01.2027', withholding: '15' }, false, 'Vadeli hesap');
  assert.ok(ok.ok && ok.value.rate === 0.45 && ok.value.withholding === 0.15 && ok.value.end === '2027-01-02' && ok.value.name === 'Vadeli hesap');
});

test('validateHolding ve değer', () => {
  const r = validateHolding({ ...emptyHoldingForm(trI18n.t, 'gold'), quantity: '12,5', unitPrice: '4.012,50' });
  assert.ok(r.ok && r.value.name === 'Gram altın' && r.value.unit === 'gram' && r.value.quantity === 12.5 && r.value.unitPrice === 4012.5);
  const h = { quantity: 100, unit_price: 42.35, cost_total: 4000 } as HoldingRow;
  assert.equal(holdingValue(h), 4235);
  assert.equal(holdingGain(h), 235);
});

test('validateGoal: hesap bağlıysa elle biriken yok sayılır', () => {
  const r = validateGoal({ ...emptyGoalForm(), name: 'Tatil', target: '20.000', accountId: 'a1', saved: 'xx' });
  assert.ok(r.ok && r.value.saved === 0 && r.value.targetDate === null);
});

test('netWorthFrom: krediler ve KMH borç tarafında', () => {
  const loans = [{ principal: 1200, monthly_rate: 0, payment: 100, term_count: 12, paid_count: 3, closed_on: null } as LoanRow];
  const nw = netWorthFrom([
    { part: 'liquid', amount: -2000 }, { part: 'deposits', amount: 10000 }, { part: 'holdings', amount: 6300 },
    { part: 'receivables', amount: 3000 }, { part: 'cards', amount: -4500 }, { part: 'payables', amount: -1000 },
  ], loans);
  assert.equal(nw.parts.find((p) => p.part === 'loans')!.amount, -900);
  assert.equal(nw.assets, 19300);
  assert.equal(nw.liabilities, -8400);
  assert.equal(nw.total, 10900);
  const { assets, debts, scale } = netWorthSides(nw);
  assert.deepEqual(assets.items.map((i) => i.part), ['deposits', 'holdings', 'receivables']);
  assert.equal(assets.total, 19300);
  assert.deepEqual(debts.items.map((i) => [trI18n.t(i.labelKey), i.amount]), [
    ['Kredi kartı borcu', 4500], ['Eksi bakiye (KMH)', 2000], ['Kişilere borçlar', 1000], ['Kredi borcu (kalan anapara)', 900],
  ]);
  assert.equal(debts.total, 8400);
  assert.equal(scale, 19300);
});

test('otomatik kur: seçilince ad, birim, fiyat dolar; fiyat zorunlu değil', () => {
  const f = applyRate(emptyHoldingForm(trI18n.t, 'gold'), { code: 'CEYREK', name: 'Çeyrek altın', kind: 'gold', unit: 'adet', price: 9876, source: 'Piyasa', rate_date: '2026-12-01', fetched_at: '' }, trI18n);
  assert.equal(f.priceCode, 'CEYREK');
  assert.equal(f.unit, 'adet');
  const r = validateHolding({ ...f, quantity: '3', unitPrice: '' });
  assert.ok(r.ok && r.value.priceCode === 'CEYREK' && r.value.quantity === 3);
  const manual = validateHolding({ ...applyRate(f, null, trI18n), quantity: '3', unitPrice: '' });
  assert.ok(!manual.ok && manual.errors.unitPrice);
});

test('özet kurları: seçim ve gösterim', async () => {
  const { toggleCode, rateText, rateShortName } = await import('../src/savings.ts');
  assert.deepEqual(toggleCode(['USD', 'EUR'], 'EUR'), ['USD']);
  assert.deepEqual(toggleCode(['USD'], 'GRAM'), ['USD', 'GRAM']);
  assert.equal(toggleCode(Array.from({ length: 12 }, (_, i) => `C${i}`), 'X').length, 12);
  assert.equal(rateText(50.7195, trI18n.f), '50,72\u00a0₺');
  assert.equal(rateText(0.316863, trI18n.f), '0,3169\u00a0₺');
  assert.equal(rateShortName({ code: 'USD', name: 'Amerikan doları', kind: 'fx' }, trI18n), 'USD');
  assert.equal(rateShortName({ code: 'GRAM', name: 'Gram altın', kind: 'gold' }, trI18n), 'Gram altın');
  assert.equal(rateShortName({ code: 'GRAM', name: 'Gram altın', kind: 'gold' }, enI18n), 'Gram gold');
});

test('kur alarmı yardımcıları', async () => {
  const { alertDistancePct, alertTargetDraft, alertTargetText, guessDirection, validateAlertTarget } = await import('../src/savings.ts');
  assert.deepEqual(validateAlertTarget('45,50'), { ok: true, value: 45.5 });
  assert.deepEqual(validateAlertTarget('3.100'), { ok: true, value: 3100 });
  assert.equal(validateAlertTarget('0').ok, false);
  assert.equal(validateAlertTarget('abc').ok, false);
  assert.equal(alertDistancePct(40, 42), 5);
  assert.equal(alertDistancePct(null, 42), null);
  assert.equal(guessDirection(40, 42), 'above');
  assert.equal(guessDirection(40, 38), 'below');
  assert.equal(alertTargetDraft(4321.5, trI18n.f), '4321,50');
  assert.match(alertTargetText({ direction: 'below', target: 3100 }, trI18n.f), /^≤ 3\.100,00\u00a0₺$/);
});
