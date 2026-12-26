import './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  addPartyEntry, emptyPartyEntry, emptyPartyForm, isPartyTarget, partyDelta, partyFormFrom, partyStatement, partyTotals, transferGroups, validateParty, validatePartyEntry,
  type PartyRow, type TransactionListRow, type TransferTarget,
} from '../src/index.ts';

const row = (x: Partial<TransactionListRow>): TransactionListRow => ({ id: 'x', kind: 'transfer', occurred_on: '2026-12-20', account_id: 'bank', amount: 100, counter_amount: null, ...x }) as TransactionListRow;
const party = (x: Partial<PartyRow>): PartyRow => ({
  id: 'p', name: 'Ali', party_type: 'person', currency: 'TRY', balance: 0, balance_base: null, opening_balance: 0, exclude_from_stats: false, display_order: null, movement_count: 0, last_on: null, ...x,
});

test('cari toplamları: artı alacak, eksi borç, istatistik dışı sayılmaz', () => {
  assert.deepEqual(partyTotals([party({ balance: 700, balance_base: 700 }), party({ balance: -300.5, balance_base: -300.5 }), party({ balance: 10, balance_base: 450, currency: 'USD' }), party({ balance: 999, balance_base: 999, exclude_from_stats: true })]),
    { receivable: 1150, payable: 300.5 });
});

test('cari ekstresi: her hareketten sonraki bakiye, ileri tarihli dahil', () => {
  const rows = [
    row({ occurred_on: '2026-12-30', account_id: 'p', amount: 50 }), // alacağım (ileri tarihli)
    row({ kind: 'income', account_id: 'p', amount: 400 }), row({ kind: 'expense', account_id: 'p', amount: 900 }), row({ amount: 20, counter_amount: 500 }),
  ];
  assert.deepEqual(rows.map((r) => partyDelta(r, 'p')), [-50, 400, -900, 500]);
  assert.deepEqual(partyStatement(rows, 'p', 200, '2026-12-26').map((l) => l.after), [150, 200, -200, 700]); // açılış 200
});

test('cari formu: açılış bakiyesinin yönü', () => {
  const r = validateParty({ ...emptyPartyForm(), name: ' Ali ', opening: '1.250,50', side: 'me' });
  assert.ok(r.ok && r.value.opening === -1250.5 && r.value.name === 'Ali');
  const f = partyFormFrom(party({ opening_balance: -1250.5 }));
  assert.equal(f.side, 'me');
  assert.ok(!validateParty(emptyPartyForm()).ok);
});

test('cari hareketi: doğru kayda dönüşür; döviz hesabında iki tutar', async () => {
  const accounts = [{ id: 'try', currency: 'TRY' }, { id: 'usd', currency: 'USD' }];
  const calls: [string, Record<string, unknown>][] = [];
  const db = { rpc: (n: string, a: Record<string, unknown>) => { calls.push([n, a]); return Promise.resolve({ data: 'id', error: null }); }, from: () => null };
  const send = async (patch: object) => {
    const r = validatePartyEntry({ ...emptyPartyEntry('2026-12-26', 'try'), amount: '900', ...patch }, { currency: 'TRY' }, accounts);
    assert.ok(r.ok, JSON.stringify(r));
    await addPartyEntry(db, 'b', 'p', r.value);
    return calls.at(-1)!;
  };
  let [n, a] = await send({ move: 'gave' });
  assert.deepEqual([n, a.p_from, a.p_to, a.p_amount, a.p_counter_amount], ['add_transfer', 'try', 'p', 900, null]);
  [n, a] = await send({ move: 'gave', accountId: 'usd', accountAmount: '20' });
  assert.deepEqual([a.p_from, a.p_amount, a.p_counter_amount], ['usd', 20, 900]);
  [n, a] = await send({ move: 'got', accountId: 'usd', accountAmount: '20' });
  assert.deepEqual([a.p_from, a.p_to, a.p_amount, a.p_counter_amount], ['p', 'usd', 900, 20]);
  [n, a] = await send({ move: 'bought', categoryId: 'c' });
  assert.deepEqual([n, a.p_kind, a.p_account, a.p_category], ['add_transaction', 'expense', 'p', 'c']);
  [n, a] = await send({ move: 'sold' });
  assert.deepEqual([a.p_kind, a.p_account], ['income', 'p']);
  const bad = validatePartyEntry({ ...emptyPartyEntry('2026-12-26', null), move: 'bought' }, { currency: 'TRY' }, accounts);
  assert.ok(!bad.ok && bad.errors.amount && bad.errors.categoryId && !bad.errors.accountId);
});

test('transfer hedeflerinde cariler ayrı başlıkta', () => {
  const x = (id: string, detail: string): TransferTarget => ({ kind: 'account', id, name: id, detail, amount: 0, due_date: null, currency: 'TRY' });
  const g = transferGroups(['account', 'card'], [x('a', 'Vadesiz'), x('b', 'Nakit'), x('p', 'Cari')], 'a');
  assert.deepEqual(g.map((k) => [k.label, k.list.map((t) => t.id)]), [['transfer.group.account', ['b']], ['transfer.group.party', ['p']]]);
  assert.ok(isPartyTarget(x('p', 'Cari')));
});
