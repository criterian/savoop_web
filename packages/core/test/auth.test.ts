import { enI18n, trI18n } from './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('Google / Apple dönüş adresi ve Apple adı', async () => {
  const { appleFullName, oauthResultFromUrl, authErrorMessage } = await import('../src/auth.ts');
  assert.deepEqual(oauthResultFromUrl('savoop://auth/callback?code=abc123'), { code: 'abc123' });
  assert.deepEqual(oauthResultFromUrl('exp://192.168.1.2:8081/--/auth/callback?code=x#'), { code: 'x' });
  assert.deepEqual(oauthResultFromUrl('savoop://auth/callback#error=access_denied&error_description=User+cancelled'), { error: 'User cancelled' });
  assert.equal(oauthResultFromUrl('savoop://auth/callback'), null);
  assert.equal(appleFullName({ givenName: 'Ali', familyName: ' ' }), 'Ali');
  assert.equal(appleFullName(null), null);
  assert.equal(trI18n.t.msg(authErrorMessage('Unsupported provider: provider is not enabled')), 'Bu giriş yöntemi henüz açık değil.');
});

test('şifre sıfırlama: yeni şifre kontrolü ve kurtarma oturumu', async () => {
  const { newPasswordError, isRecoverySession, authErrorMessage } = await import('../src/auth.ts');
  assert.equal(trI18n.t.msg(newPasswordError('12345', '12345')!), 'Şifre en az 6 karakter olmalı.');
  assert.equal(trI18n.t.msg(newPasswordError('123456', '123457')!), 'Şifreler aynı değil.');
  assert.equal(newPasswordError('123456', '123456'), null);
  const jwt = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;
  assert.equal(isRecoverySession(jwt({ amr: [{ method: 'recovery', timestamp: 1 }] })), true);
  assert.equal(isRecoverySession(jwt({ amr: [{ method: 'password', timestamp: 1 }] })), false);
  assert.equal(isRecoverySession(jwt({ sub: 'ü' })), false);
  assert.equal(isRecoverySession('bozuk'), false);
  assert.equal(isRecoverySession(null), false);
  assert.match(trI18n.t.msg(authErrorMessage('New password should be different from the old password.')), /farklı/);
  assert.match(trI18n.t.msg(authErrorMessage('invalid flow state, no valid flow state found')), /süresi dolmuş/);
});
