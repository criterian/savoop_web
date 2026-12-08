import { enI18n, trI18n } from './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { accountChoices, cashFlowAlert, parseSignedAmount, validateAccount, validateTransfer, type AccountRow } from '../src/accounts.ts';

test('parseSignedAmount', () => {
  assert.equal(parseSignedAmount('-1.250,50'), -1250.5);
  assert.equal(parseSignedAmount('7.500'), 7500);
  assert.equal(parseSignedAmount('abc'), null);
});

test('validateAccount: vadesiz KMH, nakit eksi olamaz', () => {
  const ok = validateAccount({ kind: 'bank', name: 'Vadesiz', balance: '-2.000', overdraftLimit: '10.000', overdraftRate: '4,25', currency: 'TRY' });
  assert.ok(ok.ok && ok.value.balance === -2000 && ok.value.overdraftLimit === 10000 && ok.value.overdraftRate === 0.0425);
  const cash = validateAccount({ kind: 'cash', name: 'Cüzdan', balance: '-5', overdraftLimit: '999', overdraftRate: '', currency: 'TRY' });
  assert.ok(!cash.ok && cash.errors.balance);
  const cashOk = validateAccount({ kind: 'cash', name: 'Cüzdan', balance: '', overdraftLimit: '999', overdraftRate: '', currency: 'TRY' });
  assert.ok(cashOk.ok && cashOk.value.overdraftLimit === 0 && cashOk.value.balance === 0);
});

test('validateTransfer: aynı hesap olmaz', () => {
  const r = validateTransfer({ fromId: 'a', toId: 'a', amount: '100', date: '01.12.2026', description: '' });
  assert.ok(!r.ok && r.errors.toId);
});

test('cashFlowAlert', () => {
  const rows = [
    { day: '2026-12-03', kind: 'fixed_expense', title: 'Kira', amount: -12000, balance: -2300 },
    { day: '2026-12-10', kind: 'income', title: 'Maaş', amount: 6000, balance: 3700 },
  ];
  assert.deepEqual(cashFlowAlert(rows, 9700, 5000), { level: 'overdraft', minBalance: -2300, minDay: '2026-12-03', firstNegativeDay: '2026-12-03' });
  assert.equal(cashFlowAlert(rows, 9700, 1000).level, 'over_limit');
  assert.equal(cashFlowAlert([], 500, 0).level, 'ok');
});

test('accountChoices: varsayılan hesap null, döviz hesabı kodla, TL-only seçimde döviz yok', () => {
  const liquid = [
    { id: 'v', kind: 'bank', name: 'Vadesiz', is_default: true, currency: 'TRY' },
    { id: 'c', kind: 'cash', name: 'Cüzdan', is_default: false, currency: 'TRY' },
    { id: 'u', kind: 'bank', name: 'Dolar', is_default: false, currency: 'USD' },
  ] as AccountRow[];
  const cards = [{ id: 'k', name: 'Bonus' }] as never[];
  assert.deepEqual(accountChoices(liquid, cards), [
    { value: null, label: 'Vadesiz', currency: 'TRY' }, { value: 'c', label: 'Cüzdan', currency: 'TRY' },
    { value: 'u', label: 'Dolar (USD)', currency: 'USD' }, { value: 'k', label: 'Bonus', currency: 'TRY' },
  ]);
  assert.deepEqual(accountChoices(liquid, [], { cards: false, baseOnly: true }).map((o) => o.value), [null, 'c']);
  assert.deepEqual(accountChoices([], [], { cards: false, fallbackLabel: trI18n.t('accounts.bankOrCash') }), [{ value: null, label: 'Banka / nakit', currency: 'TRY' }]);
});

test('money: TL tam sayı, döviz kuruşlu ve sembollü', async () => {
  const { currencyLabel } = await import('../src/format.ts');
  const money = trI18n.f.money;
  assert.equal(money(1250.6), '1.251 ₺');
  assert.equal(money(1250.5, 'USD'), '1.250,5 $');
  assert.equal(money(99, 'CHF'), '99 CHF');
  assert.equal(currencyLabel('EUR', trI18n.t), 'EUR · Euro');
  assert.equal(enI18n.f.money(1250.5, 'USD'), '$1,250.5');
  assert.equal(enI18n.f.money(1250.6), '₺1,251');
});
