import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fetchAppStatus, localized, updateRequired, versionBelow, type AppStatus } from '../src/app-status.ts';

test('sürüm karşılaştırması basamak basamak yapılır', () => {
  assert.ok(versionBelow('1.0.9', '1.0.10'));
  assert.ok(versionBelow('1.0', '1.0.1'));
  assert.ok(versionBelow('0.9.9', '1'));
  assert.ok(!versionBelow('1.0.0', '1'));
  assert.ok(!versionBelow('1.2.0', '1.1.9'));
  assert.ok(!versionBelow('2.0.0', '2.0.0'));
});

test('güncelleme yalnızca en düşük sürüm ayarlıysa ve sürüm eskiyse gerekir', () => {
  const s: AppStatus = { min_version: '1.0.2', store_url: null, ai_quick_entry: true, announcements: [] };
  assert.ok(updateRequired(s, '1.0.1'));
  assert.ok(!updateRequired(s, '1.0.2'));
  assert.ok(!updateRequired({ ...s, min_version: null }, '0.1.0'));
  assert.ok(!updateRequired(null, '0.1.0'));
  assert.ok(!updateRequired(s, null));
});

test('duyuru metni dile, yoksa İngilizceye, yoksa Türkçeye düşer', () => {
  assert.equal(localized({ tr: 'Merhaba', en: 'Hello' }, 'de'), 'Hello');
  assert.equal(localized({ tr: 'Merhaba', en: 'Hello' }, 'tr'), 'Merhaba');
  assert.equal(localized({ tr: 'Merhaba' }, 'fr'), 'Merhaba');
  assert.equal(localized({}, 'tr'), '');
  assert.equal(localized(null, 'tr'), '');
});

test('durum okunamazsa null döner', async () => {
  assert.equal(await fetchAppStatus({ rpc: async () => ({ data: null, error: { message: 'x' } }) }, 'ios'), null);
  assert.equal(await fetchAppStatus({ rpc: async () => { throw new Error('ağ'); } }, 'ios'), null);
  const ok = { min_version: null, store_url: null, ai_quick_entry: true, announcements: [] };
  assert.deepEqual(await fetchAppStatus({ rpc: async () => ({ data: ok, error: null }) }, 'web'), ok);
});
