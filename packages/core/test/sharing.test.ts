import { enI18n, trI18n } from './i18n-setup.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { inviteCodeFrom, inviteExpiresLabel, isInviteCode, normalizeInviteCode, sharingErrorMessage } from '../src/sharing.ts';

test('davet kodu yazımı sadeleşir', () => {
  assert.equal(normalizeInviteCode('abcd efgh-jkLM'), 'ABCD-EFGH-JKLM');
  assert.ok(isInviteCode(' abcdefghjklm '));
  assert.ok(!isInviteCode('ABCD-EF'));
  assert.equal(inviteCodeFrom('https://savoop.app/join/abcd-efgh-jklm'), 'ABCD-EFGH-JKLM');
});

test('süre ve hata mesajı', () => {
  const now = Date.parse('2026-12-02T10:00:00Z');
  assert.equal(trI18n.t.msg(inviteExpiresLabel('2026-12-09T10:00:00Z', now)), '7 gün kaldı');
  assert.equal(enI18n.t.msg(inviteExpiresLabel('2026-12-09T10:00:00Z', now)), '7 days left');
  assert.equal(trI18n.t.msg(inviteExpiresLabel('2026-12-02T20:00:00Z', now)), 'bugün bitiyor');
  assert.equal(trI18n.t.msg(sharingErrorMessage(new Error('Bu davetin süresi dolmuş; yeni bir davet iste'))), 'Bu davetin süresi dolmuş; yeni bir davet iste.');
  assert.equal(trI18n.t.msg(sharingErrorMessage(new Error('relation x {y}'))), 'İşlem yapılamadı. Biraz sonra tekrar dene.');
});
