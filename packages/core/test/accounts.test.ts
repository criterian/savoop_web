import { enI18n, trI18n } from './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { entryErrorMessage } from '../src/entries.ts';
import { accountChoices, accountsTotal, cashFlowAlert, moveItem, parseSignedAmount, userOrder, validateAccount, validateTransfer, type AccountRow } from '../src/accounts.ts';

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
  assert.equal(accountChoices(liquid, [], { cards: false, baseOnly: true, currency: 'USD' }).length, liquid.filter((x) => x.currency === 'TRY' || x.currency === 'USD').length);
  assert.deepEqual(accountChoices([], [], { cards: false, fallbackLabel: trI18n.t('accounts.bankOrCash') }), [{ value: null, label: 'Banka / nakit', currency: 'TRY' }]);
});

test('money: her para birimi kuruşuyla ve sembollü', async () => {
  const { currencyLabel } = await import('../src/format.ts');
  const money = trI18n.f.money;
  assert.equal(money(1250.6), '1.250,60\u00a0₺');
  assert.equal(money(-0.001), '0,00\u00a0₺');
  assert.equal(money(1234567, 'JPY'), '1.234.567\u00a0¥');
  assert.equal(money(1250.5, 'USD'), '1.250,50\u00a0$');
  assert.equal(money(99, 'CHF'), '99,00\u00a0CHF');
  assert.equal(currencyLabel('EUR', trI18n.t), 'EUR · Euro');
  assert.equal(enI18n.f.money(1250.5, 'USD'), '$1,250.50');
  assert.equal(enI18n.f.money(1250.6), '₺1,250.60');
});

test('formatAmountInput: yazarken binlik ayraç, ondalık korunur', async () => {
  const { formatAmountInput: F, inputNumber } = await import('../src/i18n/format.ts');
  const type = (locale: 'tr' | 'en' | 'fr', keys: string, max = 2) => {
    let v = '';
    for (const k of keys) v = F(k === '<' ? v.slice(0, -1) : v + k, v, locale, max);
    return v;
  };
  assert.equal(type('tr', '1250000'), '1.250.000');
  assert.equal(type('tr', '1250,5'), '1.250,5');
  assert.equal(type('tr', '1250.5'), '1.250,5'); // klavyedeki nokta ondalık sayılır
  assert.equal(type('tr', '12,345'), '12,34');
  assert.equal(type('tr', '12,123456', 6), '12,123456');
  assert.equal(type('en', '1250000.25'), '1,250,000.25');
  assert.equal(type('en', '1250,5'), '1,250.5');
  assert.equal(type('fr', '1234567,8'), '1 234 567,8');
  assert.equal(type('tr', ',5'), '0,5');
  assert.equal(type('tr', '007'), '7');
  assert.equal(type('tr', '1250<'), '125');
  assert.equal(F('-1500', '-150', 'tr'), '-1.500');
  // binlik ayracı silinirse solundaki rakam silinir
  assert.equal(F('1250', '1.250', 'tr'), '250');
  // yapıştırma
  assert.equal(F('1250.50', '', 'tr'), '1.250,5');
  assert.equal(F('1.250,50', '', 'tr'), '1.250,5');
  assert.equal(inputNumber(1250.5, 'tr'), '1.250,5');
  assert.equal(inputNumber(-12500, 'en'), '-12,500');
});

test('sayı yazımı seçimi: gösterim ve giriş seçilen ayraçlarla', async () => {
  const { createFormat, formatAmountInput, parseLocaleNumber, numberFormatSample } = await import('../src/i18n/format.ts');
  assert.equal(createFormat('tr', 'period').money(1234567.5), '1,234,567.50\u00a0₺');
  assert.equal(createFormat('en', 'comma').money(1234567.5), '₺1.234.567,50');
  assert.equal(createFormat('de', 'apostrophe').money(1250, 'USD'), "1'250.00\u00a0$");
  assert.equal(createFormat('en', 'space').number(1234), '1 234');
  assert.equal(createFormat('tr', 'period').numericDate('2026-12-08'), '08.12.2026'); // tarihler değişmez
  assert.equal(createFormat('tr', 'auto').money(1234.5), '1.234,50\u00a0₺');
  let v = '';
  for (const k of '1250000.5') v = formatAmountInput(v + k, v, 'tr', 2, 'period');
  assert.equal(v, '1,250,000.5');
  assert.equal(parseLocaleNumber(v, 'tr', 2, 'period'), 1250000.5);
  assert.equal(parseLocaleNumber('1.250', 'en', 2, 'comma'), 1250);
  assert.equal(numberFormatSample('tr', 'auto'), '1.234.567,89');
  assert.equal(numberFormatSample('tr', 'period'), '1,234,567.89');
});

test('sıra, istatistik dışı toplam ve taşıma', () => {
  const row = (o: Partial<AccountRow>) => ({ balance: 0, balance_base: null, currency: 'TRY', ...o }) as AccountRow;
  assert.equal(accountsTotal([row({ balance: 100, balance_base: 100 }), row({ balance: 10, balance_base: 400, currency: 'USD' }), row({ balance: 50, balance_base: 50, exclude_from_stats: true })]), 500);
  assert.equal(accountsTotal([row({ balance: 10, currency: 'USD' })]), 0);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 9), ['b', 'c', 'a']);
  const byBalance = (a: AccountRow, b: AccountRow) => b.balance - a.balance;
  assert.deepEqual(userOrder([row({ balance: 1 }), row({ balance: 2 })], byBalance).map((a) => a.balance), [2, 1]);
  assert.deepEqual(userOrder([row({ balance: 1, display_order: 1 }), row({ balance: 2 })], byBalance).map((a) => a.balance), [1, 2]);
});
test('arşiv reddi kullanıcının dilinde gösterilir', () => {
  assert.equal(entryErrorMessage(new Error('borcu olan kart arşivlenemez')).key, 'dbError.archiveDebt');
  assert.equal(entryErrorMessage(new Error('bu hesaba bağlı ödeme ya da hedef var')).key, 'dbError.archiveLinked');
  assert.equal(entryErrorMessage(new Error('son açık hesap arşivlenemez')).key, 'dbError.archiveLast');
});
