import { trI18n as i18n } from './i18n-setup.ts';

import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RecurringRow } from '../src/entries.ts';
import { goalFace, holdingFace, loanFace, recurringFace } from '../src/faces.ts';
import type { LoanRow } from '../src/loans.ts';

const { f } = i18n;
const rec = (over: Partial<RecurringRow>): RecurringRow => ({
  id: 'r', kind: 'fixed_expense', name: 'Kira', amount: 1000, day_of_month: 15, account_id: null, account_name: null, months_count: null, start_date: '2026-01-15',
  next_due: '2027-01-15', next_amount: 1000, remaining: 0, interval_months: 1, is_subscription: false, charge_day: null, on_card: false, currency: 'TRY', ...over,
});

test('düzenli kalem kartı: işaretler ve ayrıntılar', () => {
  assert.equal(recurringFace(rec({}), i18n).amount, f.money(1000));
  assert.equal(recurringFace(rec({ kind: 'income' }), i18n).amount, `+${f.money(1000)}`);
  assert.equal(recurringFace(rec({ kind: 'variable_expense' }), i18n).amount, `~${f.money(1000)}`);
  const usd = recurringFace(rec({ currency: 'USD', amount: 24, next_amount: 1100 }), i18n);
  assert.deepEqual([usd.amount, usd.note], [`~${f.money(1100)}`, f.money(24, 'USD')]);
  // sıradaki tutar yoksa kendi para biriminde, tahmin işareti olmadan
  assert.equal(recurringFace(rec({ currency: 'USD', amount: 24, next_amount: null }), i18n).amount, f.money(24, 'USD'));
  const yearly = recurringFace(rec({ interval_months: 12, amount: 1200, next_due: null }), i18n);
  assert.equal(yearly.label, 'Yılda bir');
  assert.deepEqual(yearly.fields.map((x) => x.label), ['Hesap']);
  assert.match(yearly.line!, /^Aylık karşılığı/);
});

test('kredi kartı: açık kredide kalanlar, kapalı kredide tutar yok', () => {
  const loan: LoanRow = { id: 'l', name: 'Taşıt', lender: 'Garanti', kind: 'vehicle', principal: 1200, monthly_rate: 0, term_count: 12, payment: 100, first_due: '2026-01-01',
    paid_count: 3, next_due: '2026-04-01', account_id: null, account_name: null, closed_on: null, currency: 'TRY', fx_rate: 1 };
  const face = loanFace(loan, [], i18n);
  assert.equal(face.progress, 0.25);
  assert.deepEqual(face.fields.slice(2).map((x) => x.value), [f.money(900), '9']);
  const closed = loanFace({ ...loan, closed_on: '2026-05-01' }, [], i18n);
  assert.deepEqual([closed.amount, closed.fields.length, closed.dimmed], [undefined, 0, true]);
});

test('hedef ve varlık kartı', () => {
  const goal = { id: 'g', name: 'Tatil', target_amount: 1000, target_date: null, account_id: null, account_name: null, saved_amount: 1200, current_amount: 1200, months_left: null, monthly_needed: null, note: null };
  const done = goalFace(goal, i18n);
  assert.deepEqual([done.tag, done.progress, done.fields.length, done.line], ['Hedefe ulaştın', 1, 1, undefined]);
  assert.equal(goalFace({ ...goal, current_amount: 250 }, i18n).fields[1].value, f.money(750));
  const h = { id: 'h', kind: 'fx' as const, name: 'Dolar', unit: 'USD', quantity: 10, unit_price: 40, price_on: '2026-12-25', cost_total: 500, note: null, price_code: 'USD' };
  assert.equal(holdingFace(h, i18n).fields[2].value, f.money(-100));
  assert.equal(holdingFace({ ...h, cost_total: null }, i18n).fields.length, 2);
});
