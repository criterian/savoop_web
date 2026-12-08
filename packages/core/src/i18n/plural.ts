import type { Locale } from './locales.ts';

type Category = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** Intl.PluralRules olmayan ortamlar (React Native Hermes) için CLDR kurallarının tam sayı kısmı */
const fallback: Record<Locale, (n: number) => Category> = {
  en: (n) => (n === 1 ? 'one' : 'other'),
  tr: (n) => (n === 1 ? 'one' : 'other'),
  de: (n) => (n === 1 ? 'one' : 'other'),
  it: (n) => (n === 1 ? 'one' : 'other'),
  es: (n) => (n === 1 ? 'one' : 'other'),
  pt: (n) => (n === 0 || n === 1 ? 'one' : 'other'),
  fr: (n) => (n === 0 || n === 1 ? 'one' : 'other'),
  zh: () => 'other',
  ru: (n) => {
    if (!Number.isInteger(n)) return 'other';
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return 'one';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'few';
    return 'many';
  },
  ar: (n) => {
    if (!Number.isInteger(n)) return 'other';
    const m100 = n % 100;
    if (n === 0) return 'zero';
    if (n === 1) return 'one';
    if (n === 2) return 'two';
    if (m100 >= 3 && m100 <= 10) return 'few';
    if (m100 >= 11) return 'many';
    return 'other';
  },
};

/** Çoğul biçim seçici: Intl.PluralRules varsa onu, yoksa yerleşik kuralları kullanır */
export function pluralSelector(locale: Locale, tag: string): (n: number) => Category {
  try {
    if (typeof Intl.PluralRules === 'function') {
      const r = new Intl.PluralRules(tag);
      return (n) => r.select(n) as Category;
    }
  } catch {
    // yerleşik kurallara düş
  }
  return fallback[locale];
}

/** İngilizce sıra sayısı eki (1st, 2nd, 3rd, 11th) */
export function englishOrdinal(n: number): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'st';
  if (m10 === 2 && m100 !== 12) return 'nd';
  if (m10 === 3 && m100 !== 13) return 'rd';
  return 'th';
}
