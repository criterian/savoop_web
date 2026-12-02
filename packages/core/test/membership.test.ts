import { test } from 'node:test';
import assert from 'node:assert/strict';

import { deleteConfirmed, displayNameOf, initials, plans, validateEmailChange, validatePasswordChange, yearlySavingPct } from '../src/membership.ts';

test('baş harfler ve görünen ad', () => {
  assert.equal(initials('ali özen', 'a@b.co'), 'AÖ');
  assert.equal(initials('  ', 'ilker@x.com'), 'İ');
  assert.equal(displayNameOf(null, 'deniz@x.com'), 'deniz');
});

test('şifre ve e-posta kuralları', () => {
  assert.ok(validatePasswordChange('kisa1', 'kisa1').password);
  assert.ok(validatePasswordChange('sadeceharf', 'sadeceharf').password);
  assert.equal(validatePasswordChange('Guclu123', 'Guclu124').confirm, 'Şifreler aynı değil.');
  assert.deepEqual(validatePasswordChange('Guclu123', 'Guclu123'), {});
  assert.ok(validateEmailChange('a@b', null));
  assert.ok(validateEmailChange('A@b.co', 'a@b.co'));
  assert.equal(validateEmailChange('yeni@b.co', 'a@b.co'), null);
});

test('silme onayı ve yıllık indirim', () => {
  assert.ok(deleteConfirmed(' sil '));
  assert.ok(!deleteConfirmed('sl'));
  assert.ok(yearlySavingPct(plans.pro) > 0);
  assert.equal(yearlySavingPct(plans.free), 0);
});
