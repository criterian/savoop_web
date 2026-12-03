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
  assert.equal(authErrorMessage('Unsupported provider: provider is not enabled'), 'Bu giriş yöntemi henüz açık değil.');
});
