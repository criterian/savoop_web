import { test } from 'node:test';
import assert from 'node:assert/strict';

import { bankBadge, bankFromIban, bankLogoUrl, bankFromName, foldBankText, nameInitials, type Bank } from '../src/banks.ts';

const b = (code: string, eft: string | null, aliases: string[]): Bank => ({
  code, name: code, initials: code.slice(0, 2).toUpperCase(), color: '#000000', ink: '#FFFFFF', eft_code: eft, aliases, logo_path: null,
});
const banks = [
  b('garanti', '00062', ['garanti', 'bonus']),
  b('isbank', '00064', ['is bankasi', 'maximiles']),
  b('yapikredi', '00067', ['yapi kredi']),
  b('vakifbank', '00015', ['vakifbank', 'vakif']),
  b('vakifkatilim', '00210', ['vakif katilim']),
  b('qnb', '00111', ['qnb']),
  b('enpara', null, ['enpara']),
  b('ing', '00099', ['ing']),
];

test('banka: ad sadeleştirme ve kelime sınırı', () => {
  assert.equal(foldBankText('Yapı Kredi-Konyaaltı'), 'yapi kredi konyaalti');
  assert.equal(bankFromName(banks, 'İş Bankası - Maaş')?.code, 'isbank');
  assert.equal(bankFromName(banks, 'İşbankası Taksitli KMH')?.code, 'isbank'); // bitişik yazım
  assert.equal(bankFromName(banks, 'Bonus Kart')?.code, 'garanti');
  assert.equal(bankFromName(banks, 'Maximiles')?.code, 'isbank');
  assert.equal(bankFromName(banks, 'Vakıf Katılım altın')?.code, 'vakifkatilim'); // en uzun eşleşme
  assert.equal(bankFromName(banks, 'ING')?.code, 'ing');
  assert.equal(bankFromName(banks, 'Kesinti biriktirme'), null); // "ing" kelime içinde değil
  assert.equal(bankFromName(banks, 'Nakit'), null);
});

test('banka: IBAN kodu, seçim önceliği ve baş harf yedeği', () => {
  assert.equal(bankFromIban(banks, 'TR33 0006 2005 1978 6457 8413 26')?.code, 'garanti');
  assert.equal(bankFromIban(banks, 'DE89370400440532013000'), null);
  // ad IBAN'dan önce: Enpara IBAN'ı QNB kodu taşır
  assert.equal(bankBadge(banks, { name: 'Enpara', iban: 'TR000011100000000000000000' }).bank?.code, 'enpara');
  assert.equal(bankBadge(banks, { name: 'Maaş hesabı', iban: 'TR000011100000000000000000' }).bank?.code, 'qnb');
  assert.equal(bankBadge(banks, { name: 'Bonus', bank_code: 'qnb' }).bank?.code, 'qnb');
  const none = bankBadge(banks, { name: 'ev hesabı' });
  assert.equal(none.bank, null);
  assert.equal(none.initials, 'EH');
  assert.equal(nameInitials('Nakit'), 'N');
  assert.equal(nameInitials('  '), '?');
});

test('banka: logo adresi', () => {
  assert.equal(bankLogoUrl('https://db.example.com/', 'garanti-1765400000000.png'),
    'https://db.example.com/storage/v1/object/public/bank-logos/garanti-1765400000000.png');
  const withLogo = [{ ...banks[0], logo_path: 'garanti-1.png' }];
  assert.equal(bankBadge(withLogo, { name: 'Bonus' }).logo, 'garanti-1.png');
  assert.equal(bankBadge(withLogo, { name: 'Nakit' }).logo, null);
});
