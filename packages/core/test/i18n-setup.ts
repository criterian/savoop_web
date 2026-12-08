/** Testler için hazır çeviri nesneleri. Formlara yazılan sayılar Türkçe biçimde (1.250,50) kabul edilir. */
import { createI18n } from '../src/i18n/index.ts';
import { setInputLocale } from '../src/i18n/format.ts';
import { en } from '../src/messages/en.ts';
import { tr } from '../src/messages/tr.ts';

setInputLocale('tr');
export const trI18n = createI18n('tr', tr, en);
export const enI18n = createI18n('en', en);
