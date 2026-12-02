import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  activeFilterCount, emptyTransactionFilter, filterFromQuery, filterToQuery, groupByDay, presetRange, transactionTitle,
} from '../src/reports.ts';

test('hazır tarih aralıkları (devir günü 15)', () => {
  const f = emptyTransactionFilter();
  assert.deepEqual(presetRange(f, 15, '2026-12-02'), { from: '2026-11-15', to: '2026-12-14' });
  assert.deepEqual(presetRange({ ...f, preset: 'prev_period' }, 15, '2026-12-02'), { from: '2026-10-15', to: '2026-11-14' });
  assert.deepEqual(presetRange({ ...f, preset: 'month' }, 15, '2026-12-02'), { from: '2026-12-01', to: '2026-12-02' });
  assert.deepEqual(presetRange({ ...f, preset: 'last30' }, 15, '2026-12-02'), { from: '2026-11-03', to: '2026-12-02' });
  assert.deepEqual(presetRange({ ...f, preset: 'custom', from: '01.11.2026', to: '' }, 15, '2026-12-02'), { from: '2026-11-01', to: null });
  assert.deepEqual(presetRange({ ...f, preset: 'all' }, 15, '2026-12-02'), { from: null, to: null });
});

test('filtre sayısı ve adres çubuğu gidiş-dönüş', () => {
  const f = { ...emptyTransactionFilter(), preset: 'custom' as const, from: '01.11.2026', kinds: ['expense' as const], categories: ['c1', 'c2'], search: 'migros' };
  assert.equal(activeFilterCount(f), 3);
  assert.deepEqual(filterFromQuery(filterToQuery(f)), f);
  assert.deepEqual(filterFromQuery({ tur: 'expense,uydurma', donem: 'yok' }).kinds, ['expense']);
});

test('günlere göre gruplama ve başlık', () => {
  const rows = [
    { occurred_on: '2026-12-02', kind: 'expense' as const, amount_base: 100 },
    { occurred_on: '2026-12-02', kind: 'income' as const, amount_base: 500 },
    { occurred_on: '2026-12-01', kind: 'transfer' as const, amount_base: 300 },
  ];
  const g = groupByDay(rows);
  assert.equal(g.length, 2);
  assert.equal(g[0]!.net, 400);
  assert.equal(g[1]!.net, 0);
  assert.equal(transactionTitle({ kind: 'transfer', description: null, category: null, account: 'Vadesiz', counter_account: 'Birikim' }), 'Vadesiz → Birikim');
  assert.equal(transactionTitle({ kind: 'expense', description: null, category: 'Market › Manav', account: 'x', counter_account: null }), 'Manav');
});
