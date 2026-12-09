import { createFormat, type Format, type NumberFormatId } from './format.ts';
import { isRtl, type Locale } from './locales.ts';
import { createTranslator, type Dict, type Translate } from './translate.ts';

export * from './locales.ts';
export * from './translate.ts';
export * from './format.ts';

/** Bir dilin çevirisi ve biçimleri; arayüz bileşenleri bunu kullanır */
export interface I18n {
  locale: Locale;
  dir: 'ltr' | 'rtl';
  t: Translate;
  f: Format;
}

/** `numberFormat`: kullanıcının Ayarlar'da seçtiği sayı yazımı ('auto': dilin yazımı) */
export function createI18n(locale: Locale, messages: Dict, fallback?: Dict, numberFormat: NumberFormatId = 'auto'): I18n {
  return { locale, dir: isRtl(locale) ? 'rtl' : 'ltr', t: createTranslator(locale, messages, fallback), f: createFormat(locale, numberFormat) };
}
export * from './report.ts';
