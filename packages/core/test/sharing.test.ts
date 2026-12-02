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
  assert.equal(inviteExpiresLabel('2026-12-09T10:00:00Z', now), '7 gün kaldı');
  assert.equal(inviteExpiresLabel('2026-12-02T20:00:00Z', now), 'bugün bitiyor');
  assert.equal(sharingErrorMessage(new Error('Bu davetin süresi dolmuş; yeni bir davet iste')), 'Bu davetin süresi dolmuş; yeni bir davet iste.');
  assert.equal(sharingErrorMessage(new Error('relation x {y}')), 'İşlem yapılamadı. Biraz sonra tekrar dene.');
});
