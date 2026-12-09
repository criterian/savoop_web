import { test } from 'node:test';
import assert from 'node:assert/strict';

import { translationReport } from '../src/i18n/report.ts';
import { ar } from '../src/messages/ar.ts';
import { de } from '../src/messages/de.ts';
import { en } from '../src/messages/en.ts';
import { es } from '../src/messages/es.ts';
import { fr } from '../src/messages/fr.ts';
import { it } from '../src/messages/it.ts';
import { pt } from '../src/messages/pt.ts';
import { ru } from '../src/messages/ru.ts';
import { tr } from '../src/messages/tr.ts';
import { zh } from '../src/messages/zh.ts';

test('çoğul biçimler tek anahtar sayılır, eksik ve çevrilmemiş metinler bulunur', () => {
  const r = translationReport(
    { a: { one: '1 card', other: '{count} cards' }, b: 'Hello there', c: 'USD' },
    { x: { a: { other: '{count} kart' }, b: 'Hello there' }, y: { a: { one: 'x', few: 'y', many: 'z' } } },
  );
  assert.equal(r.keys, 3);
  assert.deepEqual(r.locales.x, { missing: ['c'], untranslated: ['b'] });
  assert.deepEqual(r.locales.y, { missing: ['b', 'c'], untranslated: [] });
});

test('hiçbir dilde eksik çeviri anahtarı yok', () => {
  const r = translationReport(en, { tr, de, fr, it, es, pt, ru, zh, ar });
  for (const [locale, { missing }] of Object.entries(r.locales)) assert.deepEqual(missing, [], `${locale} eksik: ${missing.join(', ')}`);
});
