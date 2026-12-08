import { enI18n, trI18n } from './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyUnifiedTransfer, suggestAmount, transferDetail, validateUnifiedTransfer, type TransferTarget } from '../src/transfers.ts';

const targets = [
  { kind: 'account', id: 'a1', name: 'Vadesiz', detail: null, amount: 5000, due_date: null, currency: 'TRY' },
  { kind: 'account', id: 'a2', name: 'Cüzdan', detail: null, amount: 300, due_date: null, currency: 'TRY' },
  { kind: 'account', id: 'u1', name: 'Dolar', detail: null, amount: 100, due_date: null, currency: 'USD' },
  { kind: 'card', id: 'c1', name: 'Bonus', detail: null, amount: 4250.5, due_date: '2026-12-15', currency: 'TRY' },
  { kind: 'loan', id: 'l1', name: 'İhtiyaç', detail: null, amount: 5281.37, due_date: '2026-12-15', currency: 'TRY' },
  { kind: 'debt', id: 'd1', name: 'Ayşe', detail: null, amount: 1000, due_date: null, currency: 'TRY' },
  { kind: 'debt', id: 'd2', name: 'John', detail: null, amount: 50, due_date: null, currency: 'USD' },
  { kind: 'loan', id: 'l2', name: 'Dolar kredi', detail: null, amount: 500, due_date: '2026-12-15', currency: 'USD' },
] as TransferTarget[];

test('suggestAmount: kart, kredi, borçta önerilir; hesapta boş', () => {
  assert.equal(suggestAmount(targets[3]), '4.250,5');
  assert.equal(suggestAmount(targets[0]), '');
});

test('validateUnifiedTransfer', () => {
  const base = emptyUnifiedTransfer('2026-12-01', 'a1');
  const same = validateUnifiedTransfer({ ...base, target: 'account:a1', amount: '100' }, targets);
  assert.ok(!same.ok && same.errors.target);
  const loan = validateUnifiedTransfer({ ...base, target: 'loan:l1' }, targets);
  assert.ok(loan.ok && loan.value.amount === null && loan.value.target.kind === 'loan');
  const card = validateUnifiedTransfer({ ...base, target: 'card:c1' }, targets);
  assert.ok(!card.ok && card.errors.amount);
  const debt = validateUnifiedTransfer({ ...base, target: 'debt:d1', amount: '1.500' }, targets);
  assert.ok(!debt.ok && debt.errors.amount);
  const ok = validateUnifiedTransfer({ ...base, target: 'account:a2', amount: '2.000' }, targets);
  assert.ok(ok.ok && ok.value.amount === 2000 && ok.value.date === '2026-12-01' && ok.value.counterAmount === null);
});

test('validateUnifiedTransfer: döviz', () => {
  const base = emptyUnifiedTransfer('2026-12-01', 'a1');
  const noCounter = validateUnifiedTransfer({ ...base, target: 'account:u1', amount: '5.000' }, targets);
  assert.ok(!noCounter.ok && noCounter.errors.counterAmount);
  const fx = validateUnifiedTransfer({ ...base, target: 'account:u1', amount: '5.000', counterAmount: '98,5' }, targets);
  assert.ok(fx.ok && fx.value.counterAmount === 98.5);
  const usd = emptyUnifiedTransfer('2026-12-01', 'u1');
  const card = validateUnifiedTransfer({ ...usd, target: 'card:c1', amount: '10' }, targets);
  assert.ok(!card.ok && card.errors.fromId);
  const tlDebt = validateUnifiedTransfer({ ...usd, target: 'debt:d1', amount: '10' }, targets);
  assert.ok(!tlDebt.ok && tlDebt.errors.fromId);
  const usdDebt = validateUnifiedTransfer({ ...usd, target: 'debt:d2', amount: '10' }, targets);
  assert.ok(usdDebt.ok);
  const usdLoan = validateUnifiedTransfer({ ...usd, target: 'loan:l2' }, targets);
  assert.ok(usdLoan.ok);
  const tlLoanFromUsd = validateUnifiedTransfer({ ...usd, target: 'loan:l1' }, targets);
  assert.ok(!tlLoanFromUsd.ok && tlLoanFromUsd.errors.fromId);
  const usdLoanFromTl = validateUnifiedTransfer({ ...base, target: 'loan:l2' }, targets);
  assert.ok(usdLoanFromTl.ok);
  assert.equal(suggestAmount(targets.find((t) => t.id === 'l2'), 'TRY'), '');
  assert.equal(suggestAmount(targets.find((t) => t.id === 'l2'), 'USD'), '500');
});

test('transferDetail: kart borcu kullanıcının dilinde ve kuruşuyla', () => {
  const card = { ...targets[3], detail: 'Toplam borç 4.250,50\u00a0₺' } as TransferTarget;
  assert.equal(transferDetail(card, enI18n), enI18n.t('transfer.detail.cardTotal', { amount: '₺4,250.50' }));
  assert.equal(transferDetail(card, trI18n), trI18n.t('transfer.detail.cardTotal', { amount: '4.250,50\u00a0₺' }));
  // eski sunucu biçimi (kuruşsuz)
  assert.equal(transferDetail({ ...card, detail: 'Toplam borç 4.250\u00a0₺' }, enI18n), enI18n.t('transfer.detail.cardTotal', { amount: '₺4,250.00' }));
});
