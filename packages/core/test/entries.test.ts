import { trI18n } from './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyCardForm, emptyRecurringForm, parseAmount, parsePercent, validateCard, validateRecurring, type StatementRow } from '../src/entries.ts';

test('parseAmount Türkçe biçimleri', () => {
  assert.equal(parseAmount('12.500'), 12500);
  assert.equal(parseAmount('1.250.000'), 1250000);
  assert.equal(parseAmount('12500,75'), 12500.75);
  assert.equal(parseAmount('1.250,5 ₺'), 1250.5);
  assert.equal(parseAmount('99.9'), 99.9);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('-5'), null);
});

test('parsePercent', () => {
  assert.equal(parsePercent(''), null);
  assert.equal(parsePercent('40'), 0.4);
  assert.equal(parsePercent('%25,5'), 0.255);
  assert.ok(Number.isNaN(parsePercent('150')));
});

test('validateCard', () => {
  const bad = validateCard({ ...emptyCardForm, dueDay: '32', last4: '12a4' });
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.deepEqual(Object.keys(bad.errors).sort(), ['dueDay', 'last4', 'name']);
  const good = validateCard({ name: ' Bonus ', dueDay: '12', statementDay: '', creditLimit: '80.000', last4: '4321', minRate: '' });
  assert.deepEqual(good, { ok: true, value: { name: 'Bonus', dueDay: 12, statementDay: null, creditLimit: 80000, last4: '4321', minPaymentRate: null } });
});

test('validateRecurring', () => {
  const bad = validateRecurring({ ...emptyRecurringForm('income'), name: 'Maaş', amount: '0', dayOfMonth: '15' });
  assert.equal(bad.ok, false);
  const good = validateRecurring({ ...emptyRecurringForm('fixed_expense'), name: 'Telefon', amount: '900', dayOfMonth: '20', monthsCount: '12' });
  assert.ok(good.ok && good.value.monthsCount === 12 && good.value.amount === 900);
});

test('dayOfMonth Türkçe ek', async () => {
  const { dayOfMonth } = await import('../src/format.ts');
  assert.deepEqual([1, 2, 3, 6, 9, 10, 12, 15, 20, 23, 26, 30, 31].map(dayOfMonth),
    ["1'i", "2'si", "3'ü", "6'sı", "9'u", "10'u", "12'si", "15'i", "20'si", "23'ü", "26'sı", "30'u", "31'i"]);
});

test('parseDateTR', async () => {
  const { parseDateTR, formatDateTR } = await import('../src/entries.ts');
  assert.equal(parseDateTR('30.11.2026'), '2026-11-30');
  assert.equal(parseDateTR('1/2/2027'), '2027-02-01');
  assert.equal(parseDateTR('2026-11-30'), '2026-11-30');
  assert.equal(parseDateTR('31.02.2027'), null);
  assert.equal(parseDateTR('dün'), null);
  assert.equal(formatDateTR('2026-11-30'), '30.11.2026');
});

test('validateInstallment ve validateExpense', async () => {
  const { validateInstallment, emptyInstallmentForm, ongoingLeft, validateExpense, emptyExpenseForm } = await import('../src/entries.ts');
  const bad = validateInstallment(emptyInstallmentForm('2026-11-30'));
  assert.ok(!bad.ok && bad.errors.cardId && bad.errors.amount && bad.errors.count && bad.errors.description);
  const good = validateInstallment({ ...emptyInstallmentForm('2026-11-30', 'c1'), description: 'Buzdolabı', amount: '22.050', count: '9' });
  assert.ok(good.ok && good.value.total === 22050 && good.value.monthly === null && good.value.purchaseDate === '2026-11-30');
  const monthly = validateInstallment({ ...emptyInstallmentForm('2026-11-30', 'c1'), description: 'Bilet', amountMode: 'monthly', amount: '1900', count: '3', deferCycles: '2' });
  assert.ok(monthly.ok && monthly.value.monthly === 1900 && monthly.value.deferCycles === 2);
  // devam eden taksit: tarih yerine sıradaki taksit numarası
  const old = { ...emptyInstallmentForm('2026-11-30', 'c1'), description: 'Eski', amountMode: 'monthly' as const, amount: '1000', count: '6', timing: 'ongoing' as const, currentSeq: '3', deferCycles: '2' };
  const ongoing = validateInstallment(old, { debt: 5000, installments: 0, entered: 5000, enteredOn: '2026-11-30', included: 0 });
  assert.ok(ongoing.ok && ongoing.value.purchaseDate === null && ongoing.value.currentSeq === 3 && ongoing.value.deferCycles === 0 && ongoing.value.inCardDebt);
  assert.deepEqual(ongoingLeft(old), { count: 4, per: 1000, total: 4000 });
  const over = validateInstallment({ ...old, currentSeq: '7' });
  assert.ok(!over.ok && over.errors.currentSeq);
  const e = validateExpense({ ...emptyExpenseForm('2026-11-30'), amount: '450' });
  assert.ok(!e.ok && e.errors.categoryId);
  const r = validateExpense({ ...emptyExpenseForm('2026-11-30'), kind: 'refund', amount: '99,90' });
  assert.ok(r.ok && r.value.amount === 99.9 && r.value.occurredTime === null);
  const t = validateExpense({ ...emptyExpenseForm('2026-11-30', '9:5'), kind: 'refund', amount: '10' });
  assert.ok(t.ok && t.value.occurredTime === '09:05');
  const badTime = validateExpense({ ...emptyExpenseForm('2026-11-30', '25:00'), kind: 'refund', amount: '10' });
  assert.ok(!badTime.ok && badTime.errors.occurredTime);
});

test('paymentOptions', async () => {
  const { paymentOptions } = await import('../src/entries.ts');
  assert.deepEqual(paymentOptions({ remaining: 2750, min_payment: 1100, paid: 0 }).map((o) => [o.key, o.amount]), [['full', 2750], ['min', 1100]]);
  assert.deepEqual(paymentOptions({ remaining: 1750, min_payment: 1100, paid: 1000 }).map((o) => [o.key, o.amount]), [['full', 1750], ['min', 100]]);
  assert.deepEqual(paymentOptions({ remaining: 500, min_payment: 1100, paid: 2250 }).map((o) => o.key), ['full']);
});

test('cardPaymentOptions: kesilmiş ekstrelerin toplamı; kesilmemiş ve ödenmiş ekstre katılmaz', async () => {
  const { cardPaymentOptions } = await import('../src/entries.ts');
  const s = (card: string, phase: string, remaining: number, min_payment: number, paid = 0) => ({ card_account_id: card, phase, remaining, min_payment, paid }) as StatementRow;
  const rows = [s('a', 'overdue', 100.1, 150), s('a', 'due', 1000.2, 400, 100), s('a', 'open', 500, 200), s('b', 'open', 500, 200), s('c', 'paid', 0, 100, 500), s('d', 'due', 80, 200)];
  assert.deepEqual(cardPaymentOptions(rows, 'a').map((o) => [o.key, o.amount]), [['full', 1100.3], ['min', 400.1]]);
  assert.deepEqual(cardPaymentOptions(rows, 'b'), []);
  assert.deepEqual(cardPaymentOptions(rows, 'c'), []);
  assert.deepEqual(cardPaymentOptions(rows, 'd').map((o) => o.key), ['full']);
});

test('occurrencePhaseKey', async () => {
  const { occurrencePhaseKey } = await import('../src/entries.ts');
  const occurrencePhaseLabel = (o: Parameters<typeof occurrencePhaseKey>[0]) => trI18n.t(occurrencePhaseKey(o));
  assert.equal(occurrencePhaseLabel({ phase: 'done', kind: 'income', on_card: false }), 'Geldi');
  assert.equal(occurrencePhaseLabel({ phase: 'done', kind: 'variable_expense', on_card: true }), 'Tutar girildi · ekstrede');
  assert.equal(occurrencePhaseLabel({ phase: 'overdue', kind: 'fixed_expense', on_card: false }), 'Günü geçti');
});

test('form doldurma ve geri doğrulama aynı değeri verir', async () => {
  const e = await import('../src/entries.ts');
  const card = { id: 'c', name: 'Bonus', last4: '4321', credit_limit: 80000.5, limit_group: null, due_day: 12, statement_day: null, min_payment_rate: 0.3 };
  const f = e.cardFormFrom(card);
  assert.deepEqual(f, { name: 'Bonus', dueDay: '12', statementDay: '', creditLimit: '80.000,5', last4: '4321', minRate: '30' });
  const v = e.validateCard(f);
  assert.ok(v.ok && v.value.creditLimit === 80000.5 && v.value.minPaymentRate === 0.3);
  const bad = e.validateCard({ ...f, minRate: '150' });
  assert.ok(!bad.ok && bad.errors.minRate);
  const bs = e.validateBudgetSettings({ name: ' Ev ', periodStartDay: '15' });
  assert.ok(bs.ok && bs.value.name === 'Ev' && bs.value.periodStartDay === 15);
});

test('validateRecurring: dönemsel kalemde gün ilk ödeme tarihinden alınır', () => {
  const base = { ...emptyRecurringForm('fixed_expense'), name: 'Kasko', amount: '12.000', interval: 12 as const };
  const bad = validateRecurring(base);
  assert.ok(!bad.ok && bad.errors.firstDue && !bad.errors.dayOfMonth);
  const good = validateRecurring({ ...base, firstDue: '15.03.2027', monthsCount: '3' });
  assert.ok(good.ok && good.value.dayOfMonth === 15 && good.value.startDate === '2027-03-15' && good.value.intervalMonths === 12 && good.value.monthsCount === 3);
  const monthly = validateRecurring({ ...emptyRecurringForm('fixed_expense'), name: 'Kira', amount: '20.000', dayOfMonth: '5' });
  assert.ok(monthly.ok && monthly.value.startDate === null && monthly.value.intervalMonths === 1);
});

test('validateRecurring: abonelik yalnızca sabit giderde, çekim günü 1-31', async () => {
  const { recurringTypeKey } = await import('../src/entries.ts');
  const recurringTypeLabel = (r: Parameters<typeof recurringTypeKey>[0]) => trI18n.t(recurringTypeKey(r));
  const sub = validateRecurring({ ...emptyRecurringForm('fixed_expense', true), name: 'Netflix', amount: '230', dayOfMonth: '15' });
  assert.ok(sub.ok && sub.value.isSubscription && sub.value.chargeDay === null);
  const bill = validateRecurring({ ...emptyRecurringForm('variable_expense', true), name: 'Elektrik', amount: '800', dayOfMonth: '20', chargeDay: '3' });
  assert.ok(bill.ok && !bill.value.isSubscription && bill.value.chargeDay === 3);
  const bad = validateRecurring({ ...emptyRecurringForm('variable_expense'), name: 'Su', amount: '300', dayOfMonth: '10', chargeDay: '40' });
  assert.ok(!bad.ok && bad.errors.chargeDay);
  assert.equal(recurringTypeLabel({ kind: 'fixed_expense', is_subscription: true }), 'Abonelik');
  assert.equal(recurringTypeLabel({ kind: 'variable_expense' }), 'Fatura');
});

test('tek seferlik gelir: kategori zorunlu değil, toplamlar ayrı', async () => {
  const { validateExpense, entryTotals } = await import('../src/entries.ts');
  const r = validateExpense({ kind: 'income', amount: '4.000', accountId: null, categoryId: null, occurredOn: '02.12.2026', occurredTime: '', description: 'İkramiye' });
  assert.ok(r.ok);
  assert.deepEqual(entryTotals([{ kind: 'expense', amount: 500 }, { kind: 'refund', amount: 100 }, { kind: 'income', amount: 4000 }]), { spent: 400, income: 4000 });
});

test('iade: tamamı, kısmi ve sınırlar', async () => {
  const { validateRefund } = await import('../src/entries.ts');
  const base = { occurredOn: '02.12.2026', occurredTime: '09:30', description: '' };
  const full = validateRefund({ ...base, mode: 'full', amount: '' }, 1400, '2026-11-20');
  assert.ok(full.ok && full.value.amount === null && full.value.occurredTime === '09:30');
  const part = validateRefund({ ...base, mode: 'partial', amount: '600' }, 1400, '2026-11-20');
  assert.ok(part.ok && part.value.amount === 600);
  assert.ok(!validateRefund({ ...base, mode: 'partial', amount: '1.500' }, 1400, '2026-11-20').ok);
  assert.ok(!validateRefund({ ...base, mode: 'full', amount: '' }, 1400, '2026-12-05').ok);
});

test('kayıt saati: boş, geçerli, geçersiz', async () => {
  const { optionalTime, withEntryTime } = await import('../src/entries.ts');
  assert.deepEqual(optionalTime(''), { time: null });
  assert.equal(optionalTime('9:5').time, '09:05');
  assert.ok(optionalTime('25:00').error);
  const seen: string[] = [];
  const q = { setHeader: (n: string, v: string) => { seen.push(`${n}=${v}`); return q; } };
  withEntryTime(q, '14:30');
  withEntryTime(q, null);
  assert.deepEqual(seen, ['x-entry-time=14:30']);
});

test('periodMovements: geldi / ödendi işaretli düzenli kayıtlar dönem listesine girer', async () => {
  const { periodMovements } = await import('../src/entries.ts');
  type Occ = Parameters<typeof periodMovements>[1][number];
  type Txn = Parameters<typeof periodMovements>[0][number];
  const occ = (x: Partial<Occ>): Occ => ({
    id: 'o', item_id: 'i', kind: 'income', name: 'Maaş', account_name: 'Banka', on_card: false, due_date: '2026-12-15',
    expected_amount: 90000, actual_amount: null, estimate_method: 'fixed', phase: 'done', ...x,
  });
  const txn = (id: string, occurred_on: Txn['occurred_on']) => ({ id, occurred_on, kind: 'expense', amount: 10 }) as Txn;
  const list = periodMovements([txn('yeni', '2026-12-20'), txn('aynı gün', '2026-12-15')], [
    occ({ id: 'maaş', actual_amount: 91230.76 }), occ({ id: 'kira', kind: 'fixed_expense', due_date: '2026-12-31' }),
    occ({ id: 'bekleyen', phase: 'upcoming', due_date: '2027-01-05' }), occ({ id: 'önceki dönem', due_date: '2026-12-14' }),
  ], '2026-12-15', '2027-01-14');
  assert.deepEqual(list.map((m) => m.row.id), ['kira', 'yeni', 'aynı gün', 'maaş']);
  assert.deepEqual(list.filter((m) => m.type === 'recurring').map((m) => [m.kind, m.amount]), [['expense', 90000], ['income', 91230.76]]);
});

test('validateRecurring: döviz yalnızca sabit gider ve abonelikte', () => {
  const f = { ...emptyRecurringForm('fixed_expense', true), name: 'Claude', amount: '20', dayOfMonth: '5', currency: 'USD' };
  const sub = validateRecurring(f);
  assert.ok(sub.ok && sub.value.currency === 'USD' && sub.value.amount === 20);
  const bill = validateRecurring({ ...f, kind: 'variable_expense' });
  assert.ok(bill.ok && bill.value.currency === 'TRY');
});
