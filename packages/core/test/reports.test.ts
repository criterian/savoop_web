import { enI18n, trI18n } from './i18n-setup.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  activeFilterCount, emptyTransactionFilter, exportFileName, sameFilter, transactionsCsv, filterFromQuery, filterToQuery, groupByDay, presetRange, fetchRecentTransactions, transactionNote, transactionTitle,
  type TransactionListRow,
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
  assert.equal(transactionTitle({ kind: 'transfer', description: null, category: null, account: 'Vadesiz', counter_account: 'Birikim' }, trI18n.t), 'Vadesiz → Birikim');
  assert.equal(transactionTitle({ kind: 'expense', description: null, category: 'Market › Manav', account: 'x', counter_account: null }, trI18n.t), 'Manav');
});

test('zaman dilimi, önceki aralık ve yüzde değişim', async () => {
  const { bucketFor, previousRange, pctChange, bucketLabel } = await import('../src/reports.ts');
  assert.equal(bucketFor('2026-11-15', '2026-12-14'), 'day');
  assert.equal(bucketFor('2026-09-01', '2026-12-02'), 'week');
  assert.equal(bucketFor('2026-01-01', '2026-12-02'), 'month');
  assert.equal(bucketFor(null, null), 'month');
  assert.deepEqual(previousRange('2026-11-15', '2026-12-14'), { from: '2026-10-16', to: '2026-11-14' });
  assert.equal(previousRange(null, '2026-12-02'), null);
  assert.equal(pctChange(112, 100), 12);
  assert.equal(pctChange(50, 0), null);
  assert.equal(bucketLabel('2026-12-07', 'week', trI18n.f), '7 Ara');
  assert.equal(bucketLabel('2026-12-07', 'week', enI18n.f), 'Dec 7');
  assert.equal(bucketLabel('2027-01-01', 'month', trI18n.f, true), 'Oca 27');
});

test('CSV: Türkçe Excel biçimi, işaret, kaçış ve formül koruması', () => {
  const base = {
    occurred_time: null, currency: 'TRY', counter_amount: null, category_id: null, account_id: 'a', account_kind: 'bank',
    counter_account: null, created_by_name: 'Ali', refund_of: null, occurrence_id: null, recurring_kind: null,
  };
  const csv = transactionsCsv([
    { ...base, id: '1', kind: 'expense', occurred_on: '2026-12-02', occurred_time: '13:05', amount: 1234.5, amount_base: 1234.5, description: 'Migros; "büyük" alışveriş', category: 'Market › Gıda', account: 'TEB' },
    { ...base, id: '2', kind: 'income', occurred_on: '2026-12-01', amount: 100, amount_base: 3500, currency: 'USD', description: '=HYPERLINK("x")', category: null, account: 'Dolar' },
  ], trI18n, { withMember: true });
  assert.ok(csv.startsWith('\uFEFFTarih;Saat;Tür;'));
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[1], '2026-12-02;13:05;Harcama;"Migros; ""büyük"" alışveriş";Market › Gıda;TEB;;-1234,50;1234,50;TRY;Ali');
  assert.equal(lines[2], '2026-12-01;;Gelir;"\'=HYPERLINK(""x"")";;Dolar;;3500,00;100,00;USD;Ali');
  assert.equal(exportFileName('2026-11-15', '2026-12-14', trI18n.t), 'savoop-islemler-2026-11-15_2026-12-14.csv');
  assert.equal(exportFileName(null, null, trI18n.t), 'savoop-islemler-tumu.csv');
});

test('kayıtlı filtre eşleşmesi adres biçimine göre', () => {
  const a = { ...emptyTransactionFilter(), kinds: ['expense' as const], search: ' migros ' };
  assert.ok(sameFilter(a, { ...a, search: 'migros' }));
  assert.ok(!sameFilter(a, emptyTransactionFilter()));
});

test('occurrenceOf: düzenli satır kendi formunda, elle girilen işlem harcama formunda açılır', async () => {
  const { occurrenceOf } = await import('../src/reports.ts');
  const row = {
    id: 'o1', kind: 'income' as const, occurred_on: '2026-12-15' as const, occurred_time: null, amount: 91230.76, currency: 'TRY', amount_base: 91230.76,
    counter_amount: null, description: 'Maaş', category_id: null, category: null, account_id: 'a', account: 'Banka', account_kind: 'bank',
    counter_account: null, created_by_name: null, refund_of: null, occurrence_id: 'o1', recurring_kind: 'income' as const,
  };
  const o = occurrenceOf(row)!;
  assert.ok(o.id === 'o1' && o.name === 'Maaş' && o.actual_amount === 91230.76 && o.phase === 'done' && !o.on_card);
  assert.equal(occurrenceOf({ ...row, recurring_kind: null }), null);
});

test('son işlemler: bugüne kadarki ilk 20 kayıt istenir', async () => {
  let args: Record<string, unknown> = {};
  const db = { rpc: async (_: string, a: Record<string, unknown>) => { args = a; return { data: [], error: null }; } };
  await fetchRecentTransactions(db as never, 'b1', 15, '2026-12-24');
  assert.equal(args.p_from, null);
  assert.equal(args.p_to, '2026-12-24');
  assert.equal(args.p_limit, 20);
  assert.equal(args.p_offset, 0);
});

test('işlem satırının alt yazısı', () => {
  const r = {
    kind: 'expense', occurred_time: '12:30', description: 'Migros', category: 'Market', account: 'Bonus', counter_account: null, recurring_kind: null, created_by_name: 'Ada',
  } as TransactionListRow;
  assert.equal(transactionNote(r, trI18n.t, false), '12:30 · Market · Bonus');
  assert.equal(transactionNote({ ...r, description: null }, trI18n.t, true), '12:30 · Bonus · Ada');
  const pay = { ...r, kind: 'card_payment' as const, category: null, account: 'Enpara', counter_account: 'Bonus' };
  assert.equal(transactionNote({ ...pay, description: 'Ekstre ödemesi' }, trI18n.t, false), '12:30 · Kart ödemesi · Enpara → Bonus');
  assert.equal(transactionNote({ ...pay, description: null }, trI18n.t, false), '12:30 · Kart ödemesi');
});
