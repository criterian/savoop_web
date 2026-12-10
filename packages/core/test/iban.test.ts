import { test } from 'node:test';
import assert from 'node:assert/strict';

import { trI18n } from './i18n-setup.ts';
import { emptyAccountForm, formatIban, ibanShareText, isValidIban, normalizeIban, validateAccount } from '../src/accounts.ts';

test('IBAN: biçim ve sağlama', () => {
  assert.equal(isValidIban('TR33 0006 1005 1978 6457 8413 26'), true);
  assert.equal(isValidIban('tr330006100519786457841326'), true);
  assert.equal(isValidIban('TR330006100519786457841327'), false); // sağlama
  assert.equal(isValidIban('TR3300061005197864578413'), false); // TR 26 karakter
  assert.equal(isValidIban('DE89 3704 0044 0532 0130 00'), true);
  assert.equal(normalizeIban(' tr33-0006 '), 'TR330006');
  assert.equal(formatIban('TR330006100519786457841326'), 'TR33 0006 1005 1978 6457 8413 26');
});

test('IBAN: hesap formu doğrular, nakitte yok sayar', () => {
  const ok = validateAccount({ ...emptyAccountForm('bank'), name: 'Garanti', iban: 'tr33 0006 1005 1978 6457 8413 26', ibanHolder: ' Ali Özen ' });
  assert.ok(ok.ok && ok.value.iban === 'TR330006100519786457841326' && ok.value.ibanHolder === 'Ali Özen');
  const bad = validateAccount({ ...emptyAccountForm('bank'), name: 'Garanti', iban: 'TR11 1111' });
  assert.equal(!bad.ok && bad.errors.iban?.key, 'validation.iban');
  const cash = validateAccount({ ...emptyAccountForm('cash'), name: 'Cüzdan', iban: 'xyz' });
  assert.ok(cash.ok && cash.value.iban === null);
});

test('IBAN: paylaşılan metin', () => {
  const text = ibanShareText({ name: 'Garanti', iban: 'TR330006100519786457841326', iban_holder: 'Ali Özen' }, trI18n.t);
  assert.equal(text, 'Alıcı: Ali Özen\nIBAN: TR33 0006 1005 1978 6457 8413 26\nGaranti');
});
