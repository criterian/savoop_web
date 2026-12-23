import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { CardSummary } from '../src/api.ts';
import { cardFloats } from '../src/card-float.ts';

const card = (id: string, statement_day: number | null, due_day: number, credit_limit: number | null = 1000): CardSummary =>
  ({ id, name: id, last4: null, credit_limit, limit_group: null, due_day, statement_day, min_payment_rate: null });
const debt = (n: number) => ({ debt: n, installments: 0, entered: null, enteredOn: null, included: 0 });
const holidays = new Set(['2027-01-01']);
const order = (cards: CardSummary[], today: string, debts = {}) => cardFloats(cards, debts, holidays, today).map((x) => [x.card.id, x.dueDate, x.days]);

// 23 Aralık 2026'da sunucudaki card_cycle_for_date ile aynı sonuçlar
const cards = [card('Opet', 23, 4), card('Adios', 20, 30), card('Maximiles', 26, 5), card('Bonus', 7, 17), card('TEB', 14, 24)];

test('vade: kesimi yeni geçen kart başta; hafta sonuna gelen son ödeme kayar', () => {
  assert.deepEqual(order(cards, '2026-12-23'), [
    ['Adios', '2027-02-01', 40], ['TEB', '2027-01-25', 33], ['Bonus', '2027-01-18', 26], ['Maximiles', '2027-01-05', 13], ['Opet', '2027-01-04', 12],
  ]);
});

test('vade: kesim günü harcaması o ekstreye, ertesi gün sonrakine girer', () => {
  assert.deepEqual(order(cards, '2026-12-24')[0], ['Opet', '2027-02-04', 42]);
});

test('vade: limiti dolmuş kart önerilmez, eşitlikte limiti bol olan başta, limiti girilmemiş kart kalır', () => {
  const list = [card('dolu', 20, 30), card('az', 20, 30), card('bol', 20, 30, 5000), card('limitsiz', 14, 24, null)];
  assert.deepEqual(order(list, '2026-12-23', { dolu: debt(1000), az: debt(400) }).map((x) => x[0]), ['bol', 'az', 'limitsiz']);
  assert.deepEqual(cardFloats([], {}, holidays, '2026-12-23'), []);
});
