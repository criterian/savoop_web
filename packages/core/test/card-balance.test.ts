import { test } from 'node:test';
import assert from 'node:assert/strict';

import './i18n-setup.ts';
import { cardBalanceFormFrom, hasCardBalance, validateCardBalance } from '../src/card-balance.ts';

test('güncel borç: boş form geçerli ve kayıt gerektirmez', () => {
  const r = validateCardBalance({ lastTotal: '', lastMin: '', total: '' });
  assert.ok(r.ok);
  assert.equal(hasCardBalance(r.value), false);
});

test('güncel borç: toplam borçtan ekstre çıkarılır, kalan döneme yazılır', () => {
  const r = validateCardBalance({ lastTotal: '12.500,50', lastMin: '2.500', total: '15.900,50' });
  assert.ok(r.ok);
  assert.deepEqual(r.value, { lastTotal: 12500.5, lastMin: 2500, open: 3400 });
  // toplam = ekstre: dönem içi tutar yok
  const e = validateCardBalance({ lastTotal: '1.000', lastMin: '', total: '1.000' });
  assert.ok(e.ok && e.value.open === null);
  // ekstre yoksa toplamın tamamı dönem içi
  const o = validateCardBalance({ lastTotal: '', lastMin: '', total: '800' });
  assert.ok(o.ok && o.value.open === 800);
  // ekstreye 2.000 ödeme kaydedilmişse toplamda 10.500,50'si yer alır
  const p = validateCardBalance({ lastTotal: '12.500,50', lastMin: '', total: '13.900,50' }, 2000);
  assert.ok(p.ok && p.value.open === 3400);
});

test('güncel borç: toplam, ekstrenin ödenmemiş kısmından az olamaz', () => {
  const r = validateCardBalance({ lastTotal: '5.000', lastMin: '', total: '4.000' });
  assert.equal(!r.ok && r.errors.total?.key, 'validation.cardTotalTooLow');
});

test('güncel borç: form kayıtlı tutarlardan toplamı geri kurar', () => {
  const f = cardBalanceFormFrom({
    last_statement_date: '2026-12-05', last_due_date: '2026-12-15', last_total: 12500.5, last_min: null, last_paid: 2000,
    open_statement_date: '2027-01-05', open_due_date: '2027-01-15', open_carried: 3400,
  });
  assert.equal(f.total, '13.900,5');
});

test('güncel borç: asgari tutar ekstre tutarı ister ve onu geçemez', () => {
  const a = validateCardBalance({ lastTotal: '', lastMin: '500', total: '' });
  assert.equal(!a.ok && a.errors.lastMin?.key, 'validation.cardMinNeedsTotal');
  const b = validateCardBalance({ lastTotal: '1.000', lastMin: '1.500', total: '' });
  assert.equal(!b.ok && b.errors.lastMin?.key, 'validation.cardMinTooHigh');
  const c = validateCardBalance({ lastTotal: 'abc', lastMin: '', total: '' });
  assert.equal(!c.ok && c.errors.lastTotal?.key, 'validation.amount');
});
