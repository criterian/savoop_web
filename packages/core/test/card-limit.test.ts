import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { CardSummary } from '../src/api.ts';
import type { Bank } from '../src/banks.ts';
import { cardLimitInfo, limitOptions, limitToSave, sharedLimitWith } from '../src/card-limit.ts';

const card = (id: string, name: string, limit: number | null, group: string | null = null, bank: string | null = null): CardSummary => ({
  id, name, last4: null, credit_limit: limit, limit_group: group, due_day: 10, statement_day: null, min_payment_rate: null, bank_code: bank,
});
const bank = (code: string, aliases: string[]): Bank => ({ code, name: code, initials: 'X', color: '#000000', ink: '#FFFFFF', eft_code: null, aliases, logo_path: null });
const banks = [bank('yapikredi', ['yapi kredi']), bank('qnb', ['qnb'])];
const cards = [
  card('q', 'QNB Go', 231380),
  card('a', 'HB Worldcard', 172900, 'g', 'yapikredi'),
  card('b', 'Opet World', 172900, 'g', 'yapikredi'),
  card('c', 'World Premium', null, null, 'yapikredi'),
];

test('kart limiti: ortak limitten bütün kartların borcu düşer', () => {
  const debts = { a: 0.1, b: 20597.27, c: 1372.4 };
  assert.deepEqual(cardLimitInfo(cards, debts, cards[1]!), { limit: 172900, cardCount: 2, used: 20597.37, remaining: 152302.63 });
  assert.deepEqual(cardLimitInfo(cards, debts, cards[2]!), cardLimitInfo(cards, debts, cards[1]!));
  assert.deepEqual(cardLimitInfo(cards, debts, cards[3]!), { limit: null, cardCount: 1, used: 1372.4, remaining: null });
  assert.equal(cardLimitInfo(cards, { q: 231400 }, cards[0]!).remaining, -20);
});

test('kart limiti: seçeneklerde grup tek satır, aynı banka başta, kartın kendisi yok', () => {
  assert.deepEqual(limitOptions(cards, banks, cards[3]!), [
    { cardId: 'a', names: ['HB Worldcard', 'Opet World'], limit: 172900, sameBank: true },
    { cardId: 'q', names: ['QNB Go'], limit: 231380, sameBank: false },
  ]);
  assert.deepEqual(limitOptions(cards, banks, cards[1]!).map((o) => [o.cardId, o.sameBank]), [['b', true], ['c', true], ['q', false]]);
  // aynı bankada limiti girilmiş olan önce gelir
  assert.deepEqual(limitOptions([cards[3]!, cards[1]!], banks, { name: 'x', bank_code: 'yapikredi' }).map((o) => o.cardId), ['a', 'c']);
  // banka seçilmemişse addan bulunur
  assert.equal(limitOptions(cards, banks, { name: 'QNB' })[0]!.cardId, 'q');
  assert.ok(limitOptions(cards, banks, { name: 'Kart' }).every((o) => !o.sameBank));
});

test('kart limiti: paylaşılan seçenek listedeki seçenekle aynı', () => {
  assert.equal(sharedLimitWith(cards, cards[2]), 'a');
  assert.equal(sharedLimitWith(cards, cards[1]), 'b');
  assert.equal(sharedLimitWith(cards, cards[0]), null);
  assert.equal(sharedLimitWith(cards, null), null);
  const options = limitOptions(cards, banks, cards[3]!);
  assert.equal(limitToSave(options, 'a', null, null), 172900);
  assert.equal(limitToSave(options, 'a', null, 200000), 200000);
  assert.equal(limitToSave(options, 'a', 'a', null), null);
  assert.equal(limitToSave(options, null, 'a', null), null);
});
