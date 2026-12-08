import type { ISODate } from '../dates.ts';
import { intlLocale, type Locale } from './locales.ts';
import { englishOrdinal } from './plural.ts';

const utc = (d: ISODate) => new Date(`${d}T00:00:00Z`);
const SYMBOLS: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
const daySuffixTR = ['u', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'];

/**
 * Dile göre sayı, para ve tarih biçimleri. Para birimi kullanıcının verisidir (TL, dolar…); yalnızca yazılışı dile göre değişir.
 * TL kuruşsuz gösterilir (1.250 ₺ / ₺1,250), dövizler kuruşuyla.
 */
export function createFormat(locale: Locale) {
  const tag = intlLocale[locale];
  const nf0 = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 });
  const nf2 = new Intl.NumberFormat(tag, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const df = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const dfLong = new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dfNumeric = new Intl.DateTimeFormat(tag, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
  const wf = new Intl.DateTimeFormat(tag, { weekday: 'long', timeZone: 'UTC' });
  const wfShort = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' });
  const mf = new Intl.DateTimeFormat(tag, { month: 'long', timeZone: 'UTC' });
  const myf = new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const msf = new Intl.DateTimeFormat(tag, { month: 'short', timeZone: 'UTC' });
  const moneyCache = new Map<string, Intl.NumberFormat>();

  const symbol = (code: string) => SYMBOLS[code] ?? code;
  const moneyFormat = (currency: string) => {
    let f = moneyCache.get(currency);
    if (!f) {
      const whole = currency === 'TRY';
      f = new Intl.NumberFormat(tag, {
        style: 'currency', currency, currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: 0, maximumFractionDigits: whole ? 0 : 2,
      });
      moneyCache.set(currency, f);
    }
    return f;
  };

  return {
    locale,
    tag,
    /** 1.250 · 1,250 */
    number: (n: number) => nf0.format(n),
    /** en çok iki ondalık: 1.250,5 */
    decimal: (n: number) => nf2.format(n),
    /** Belirli ondalıkla */
    fixed: (n: number, digits: number, grouping = true) =>
      n.toLocaleString(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: grouping }),
    percent: (ratio: number, digits = 0) => new Intl.NumberFormat(tag, { style: 'percent', maximumFractionDigits: digits }).format(ratio),
    /** Para: TL kuruşsuz yuvarlanır, döviz kuruşuyla */
    money(n: number, currency = 'TRY'): string {
      const v = currency === 'TRY' ? Math.round(n) : n;
      // Türkçede alışılan yazım: tutar önce, simge sonra (1.250 ₺, 12,5 $)
      if (locale === 'tr') return `${(currency === 'TRY' ? nf0 : nf2).format(v)} ${symbol(currency)}`;
      try {
        return moneyFormat(currency).format(v);
      } catch {
        return `${nf2.format(v)} ${currency}`;
      }
    },
    /** Fiyat: her zaman iki ondalıkla (79,99 ₺ · ₺79.99) */
    price(n: number, currency = 'TRY'): string {
      const d = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
      if (locale === 'tr') return `${n.toLocaleString(tag, d)} ${symbol(currency)}`;
      return new Intl.NumberFormat(tag, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', ...d }).format(n);
    },
    /** Kur fiyatı (TL): küçük kurlarda dört, diğerlerinde iki ondalık */
    rate(price: number): string {
      const d = price < 1 ? 4 : 2;
      if (locale === 'tr') return `${price.toLocaleString(tag, { minimumFractionDigits: d, maximumFractionDigits: d })} ₺`;
      return new Intl.NumberFormat(tag, { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d }).format(price);
    },
    currencySymbol: symbol,
    /** 12 Ara · Dec 12 */
    shortDate: (d: ISODate) => df.format(utc(d)),
    /** 12 Aralık 2026 · December 12, 2026 */
    longDate: (d: ISODate) => dfLong.format(utc(d)),
    /** 12.12.2026 · 12/12/2026 */
    numericDate: (d: ISODate) => dfNumeric.format(utc(d)),
    weekday: (d: ISODate) => wf.format(utc(d)),
    /** Tatil kayması: "12 Ara Cumartesi → 14 Ara Pazartesi" */
    shiftNote: (original: ISODate, due: ISODate) =>
      `${df.format(utc(original))} ${wf.format(utc(original))} → ${df.format(utc(due))} ${wf.format(utc(due))}`,
    weekdayShort: (d: ISODate) => wfShort.format(utc(d)),
    /** Ay adı (1–12) */
    monthName: (m: number) => mf.format(new Date(Date.UTC(2026, m - 1, 1))),
    monthShort: (m: number) => msf.format(new Date(Date.UTC(2026, m - 1, 1))),
    /** Aralık 2026 */
    monthYear: (y: number, m: number) => myf.format(new Date(Date.UTC(y, m - 1, 1))),
    /** Ayın günü sıra sayısıyla: 12'si · 12th · 12. · 12 */
    ordinalDay(n: number): string {
      switch (locale) {
        case 'tr': {
          const s = n % 10 === 0 ? ({ 10: 'u', 20: 'si', 30: 'u' } as Record<number, string>)[n] ?? 'u' : daySuffixTR[n % 10];
          return `${n}'${s}`;
        }
        case 'en':
          return `${n}${englishOrdinal(n)}`;
        case 'de':
          return `${n}.`;
        case 'fr':
          return n === 1 ? '1er' : String(n);
        case 'it':
        case 'es':
        case 'pt':
          return `${n}º`;
        case 'zh':
          return `${n}日`;
        default:
          return String(n);
      }
    },
  };
}

export type Format = ReturnType<typeof createFormat>;

/**
 * Formlara yazılan sayıların dili. Uygulama açılırken ve dil değişince ayarlanır (web: I18nProvider, mobil: dil sağlayıcısı);
 * doğrulayıcılar (parseAmount…) ve forma geri yazılan değerler bunu kullanır.
 */
let inputLocale: Locale = 'en';
export const setInputLocale = (l: Locale) => {
  inputLocale = l;
};
export const getInputLocale = () => inputLocale;
/** Dilin ondalık ayracı (formatToParts her ortamda yok: "1,5" yazımının ikinci karakteri) */
const decimalSep = (l: Locale) => new Intl.NumberFormat(intlLocale[l], { minimumFractionDigits: 1, useGrouping: false }).format(1.5).charAt(1) || '.';
/** Sayıyı forma geri yazar: gruplama yok, giriş dilinin ondalık ayracıyla (1250.5 → "1250,5" / "1250.5") */
export const inputNumber = (n: number) => String(n).replace('.', decimalSep(inputLocale));

/**
 * Kullanıcının yazdığı tutar: hem "1.250,50" hem "1,250.50" kabul edilir.
 * Tek ayraç varsa dilin ondalık ayracı belirleyicidir; 3 haneli gruplar binlik sayılır.
 */
export function parseLocaleNumber(raw: string, locale: Locale, maxDecimals = 2): number | null {
  const s = raw.replace(/[\s  ₺$€£¥']/g, '');
  if (!s) return null;
  const dec = decimalSep(locale);
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    // ikisi de varsa sondaki ondalık ayracıdır
    const d = lastDot > lastComma ? '.' : ',';
    const g = d === '.' ? ',' : '.';
    normalized = s.split(g).join('').replace(d, '.');
  } else {
    const sep = lastDot >= 0 ? '.' : lastComma >= 0 ? ',' : null;
    if (!sep) normalized = s;
    else if (new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(s) && (sep !== dec || s.split(sep).length > 2)) normalized = s.split(sep).join('');
    else if (s.split(sep).length === 2) normalized = s.replace(sep, '.');
    else return null;
  }
  if (!new RegExp(`^\\d+(\\.\\d{1,${maxDecimals}})?$`).test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}
