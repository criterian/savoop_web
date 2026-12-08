import type { ISODate } from '../dates.ts';
import { intlLocale, type Locale } from './locales.ts';
import { englishOrdinal } from './plural.ts';

const utc = (d: ISODate) => new Date(`${d}T00:00:00Z`);
const SYMBOLS: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
const daySuffixTR = ['u', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'];
const digitsCache = new Map<string, number>();
/** Para biriminin kuruş hanesi: TRY/USD 2, JPY/KRW 0, KWD 3 */
export function currencyDigits(currency: string): number {
  let d = digitsCache.get(currency);
  if (d == null) {
    try {
      d = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
    } catch {
      d = 2;
    }
    digitsCache.set(currency, d);
  }
  return d;
}

/**
 * Kullanıcının seçebildiği sayı yazımı (Ayarlar). 'auto': dilin alışılmış yazımı.
 * period 1,234.56 (ABD, İngiltere, Çin…) · comma 1.234,56 (Türkiye, Almanya, İtalya, İspanya, Brezilya…)
 * space 1 234,56 (Fransa, Rusya, İskandinavya…) · apostrophe 1'234.56 (İsviçre)
 */
export const numberFormats = ['auto', 'period', 'comma', 'space', 'apostrophe'] as const;
export type NumberFormatId = (typeof numberFormats)[number];
export const isNumberFormat = (v: unknown): v is NumberFormatId => typeof v === 'string' && (numberFormats as readonly string[]).includes(v);
const FIXED_SEPARATORS: Record<Exclude<NumberFormatId, 'auto'>, { group: string; decimal: string }> = {
  period: { group: ',', decimal: '.' },
  comma: { group: '.', decimal: ',' },
  space: { group: '\u202f', decimal: ',' },
  apostrophe: { group: "'", decimal: '.' },
};
/** Bir dil ve sayı yazımı için binlik ve ondalık ayraçları */
export function numberSeparators(locale: Locale, format: NumberFormatId = 'auto'): { group: string; decimal: string } {
  return format === 'auto' ? { group: groupSep(locale), decimal: decimalSep(locale) } : FIXED_SEPARATORS[format];
}
/** Ayarlarda gösterilen örnek: "1.234.567,89" */
export const numberFormatSample = (locale: Locale, format: NumberFormatId) => {
  const { group, decimal } = numberSeparators(locale, format);
  return `${groupDigits('1234567', group)}${decimal}89`;
};

/**
 * Dile göre sayı, para ve tarih biçimleri. Para birimi kullanıcının verisidir (TL, dolar…); yalnızca yazılışı dile göre değişir.
 * Para tutarları para biriminin kuruş hanesiyle gösterilir (1.250,00 ₺ / ₺1,250.00; yen gibi kuruşsuz birimler tam sayı).
 * `numberFormat` seçildiyse sayıların binlik ve ondalık ayraçları ona göre yazılır; simgenin yeri dile göre kalır.
 */
export function createFormat(locale: Locale, numberFormat: NumberFormatId = 'auto') {
  const tag = intlLocale[locale];
  const own = numberSeparators(locale);
  const chosen = numberSeparators(locale, numberFormat);
  const ownGroup = own.group.trim() === '' && own.group !== '' ? /[\s\u00a0\u202f]/ : null;
  /** Dilin yazdığı sayıyı seçilen ayraçlarla yeniden yazar ("1.234,5" → "1,234.5"); simge ve metin olduğu gibi kalır */
  const respell = (s: string, grouping = true): string => {
    if (numberFormat === 'auto') return s;
    return s.replace(/\d(?:[\d.,'’\s\u00a0\u202f]*\d)?/g, (span) => {
      const at = span.lastIndexOf(own.decimal);
      const intPart = (at < 0 ? span : span.slice(0, at)).replace(/\D/g, '');
      const frac = at < 0 ? '' : span.slice(at + 1).replace(/\D/g, '');
      // Rakamlar arasında dilin ayracı olmayan bir karakter varsa (ör. boşlukla ayrılmış iki sayı) dokunma
      if (at < 0 && !span.split('').every((c) => /\d/.test(c) || c === own.group || (ownGroup && ownGroup.test(c)))) return span;
      return `${grouping ? groupDigits(intPart, chosen.group) : intPart}${frac ? chosen.decimal + frac : ''}`;
    });
  };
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
      const d = currencyDigits(currency);
      f = new Intl.NumberFormat(tag, {
        style: 'currency', currency, currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: d, maximumFractionDigits: d,
      });
      moneyCache.set(currency, f);
    }
    return f;
  };

  return {
    locale,
    tag,
    /** 1.250 · 1,250 */
    number: (n: number) => respell(nf0.format(n)),
    /** en çok iki ondalık: 1.250,5 */
    decimal: (n: number) => respell(nf2.format(n)),
    /** Belirli ondalıkla */
    fixed: (n: number, digits: number, grouping = true) =>
      respell(n.toLocaleString(tag, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: grouping }), grouping),
    percent: (ratio: number, digits = 0) => respell(new Intl.NumberFormat(tag, { style: 'percent', maximumFractionDigits: digits }).format(ratio)),
    numberFormat,
    /** Para: para biriminin kuruş hanesiyle (1.250,00 ₺ · $12.50 · ¥1,250) */
    money(n: number, currency = 'TRY'): string {
      // -0,00 yazılmasın
      const v = Object.is(n, -0) || Math.abs(n) < 0.005 ? 0 : n;
      // Türkçede alışılan yazım: tutar önce, simge sonra (1.250,00 ₺, 12,50 $); araya bölünmez boşluk, satır tutarla simge arasından kırılmasın
      if (locale === 'tr') {
        const d = currencyDigits(currency);
        return respell(`${v.toLocaleString(tag, { minimumFractionDigits: d, maximumFractionDigits: d })}\u00a0${symbol(currency)}`);
      }
      try {
        return respell(moneyFormat(currency).format(v));
      } catch {
        return respell(`${new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)} ${currency}`);
      }
    },
    /** Fiyat: her zaman iki ondalıkla (79,99 ₺ · ₺79.99) */
    price(n: number, currency = 'TRY'): string {
      const d = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
      if (locale === 'tr') return respell(`${n.toLocaleString(tag, d)}\u00a0${symbol(currency)}`);
      return respell(new Intl.NumberFormat(tag, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', ...d }).format(n));
    },
    /** Kur fiyatı (TL): küçük kurlarda dört, diğerlerinde iki ondalık */
    rate(price: number): string {
      const d = price < 1 ? 4 : 2;
      if (locale === 'tr') return respell(`${price.toLocaleString(tag, { minimumFractionDigits: d, maximumFractionDigits: d })}\u00a0₺`);
      return respell(new Intl.NumberFormat(tag, { style: 'currency', currency: 'TRY', currencyDisplay: 'narrowSymbol', minimumFractionDigits: d, maximumFractionDigits: d }).format(price));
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
let inputFormat: NumberFormatId = 'auto';
/** Formların dili ve kullanıcının seçtiği sayı yazımı (Ayarlar) */
export const setInputLocale = (l: Locale, format: NumberFormatId = 'auto') => {
  inputLocale = l;
  inputFormat = format;
};
export const getInputLocale = () => inputLocale;
export const getInputFormat = () => inputFormat;
/** Dilin ondalık ayracı (formatToParts her ortamda yok: "1,5" yazımının ikinci karakteri) */
const decimalSep = (l: Locale) => new Intl.NumberFormat(intlLocale[l], { minimumFractionDigits: 1, useGrouping: false }).format(1.5).charAt(1) || '.';
/** Dilin binlik ayracı ("1.234.567" yazımının ikinci karakteri): . , boşluk */
const groupSep = (l: Locale) => {
  const c = new Intl.NumberFormat(intlLocale[l], { maximumFractionDigits: 0 }).format(1234567).charAt(1);
  return /\d/.test(c) ? '' : c;
};
/** Tam sayı hanelerini üçerli gruplar: "1234567" → "1.234.567" */
const groupDigits = (digits: string, sep: string) => (sep ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, sep) : digits);
/** Binlik ayracı yerine geçebilecek boşluklar (fr/ru: dar ya da bölünmez boşluk) ve kesme işareti (de-CH) */
const SPACES = /[\s\u00a0\u202f'’]/g;
const SEPARATORS = new Set(['.', ',', ' ', '\u00a0', '\u202f', "'", '’']);

/** Sayıyı forma geri yazar: giriş dilinin binlik ve ondalık ayracıyla (1250.5 → "1.250,5" / "1,250.5") */
export function inputNumber(n: number, locale: Locale = inputLocale, format: NumberFormatId = inputFormat): string {
  if (!Number.isFinite(n)) return '';
  const { group, decimal } = numberSeparators(locale, format);
  const [int, frac] = String(Math.abs(n)).includes('e') ? Math.abs(n).toFixed(6).replace(/0+$/, '').replace(/\.$/, '').split('.') : String(Math.abs(n)).split('.');
  return `${n < 0 ? '-' : ''}${groupDigits(int, group)}${frac ? decimal + frac : ''}`;
}

/** İki metnin ilk farklı olduğu konum */
const firstDiff = (a: string, b: string) => {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
};

/**
 * Tutar alanı yazılırken biçimlenir: binlik ayraçlar kendiliğinden eklenir (1250000 → "1.250.000"), ondalık kısım korunur.
 * `prev` alanın önceki değeridir: yeni yazılan ayraç (klavyedeki . ya da ,) ondalık sayılır; yalnızca bir binlik ayracı
 * silindiyse onun solundaki rakam silinir. Yapıştırılan metin ("1.250,50", "1,250.50") çözümlenip yeniden yazılır.
 */
export function formatAmountInput(next: string, prev = '', locale: Locale = inputLocale, maxDecimals = 2, format: NumberFormatId = inputFormat): string {
  const { group, decimal: dec } = numberSeparators(locale, format);
  let raw = next;

  // Yalnızca bir binlik ayracı silindi: ayraç yeniden ekleneceği için onun solundaki rakamı sil
  if (raw.length === prev.length - 1) {
    const at = firstDiff(raw, prev);
    const removed = prev[at];
    if (removed !== dec && SEPARATORS.has(removed) && at > 0 && /\d/.test(raw[at - 1] ?? '')) raw = raw.slice(0, at - 1) + raw.slice(at);
  }

  const negative = /^\s*-/.test(raw);
  const s = raw.replace(SPACES, '').replace(/[^\d.,]/g, '');
  const p = prev.replace(SPACES, '').replace(/[^\d.,]/g, '');

  // Yapıştırma: birden çok karakter birden geldi
  if (s.length - p.length > 1 && /[.,]/.test(s)) {
    const n = parseLocaleNumber(s, locale, maxDecimals, format);
    if (n != null) return (negative ? '-' : '') + inputNumber(n, locale, format);
  }

  // Ondalık ayracın yeri: dilin ondalık ayracı; yoksa yeni yazılan . ya da ,
  let at = s.indexOf(dec);
  if (at < 0 && s.length === p.length + 1) {
    const i = firstDiff(s, p);
    if ((s[i] === '.' || s[i] === ',') && s.slice(i + 1).replace(/\D/g, '').length <= maxDecimals) at = i;
  }

  let int = (at < 0 ? s : s.slice(0, at)).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  const frac = at < 0 ? '' : s.slice(at + 1).replace(/\D/g, '').slice(0, maxDecimals);
  if (!int && at >= 0) int = '0';
  if (!int) return negative ? '-' : '';
  return `${negative ? '-' : ''}${groupDigits(int, group)}${at >= 0 && maxDecimals > 0 ? dec + frac : ''}`;
}

/** Biçimlemeden sonra imlecin yeri: imleçten önceki rakam sayısı korunur; az önce ayraç yazıldıysa ondalık ayracın sağına gelir */
export function amountCaret(raw: string, caret: number, formatted: string): number {
  const before = raw.slice(0, caret);
  const digits = before.replace(/\D/g, '').length;
  let pos = 0;
  if (digits > 0) {
    let seen = 0;
    while (pos < formatted.length && seen < digits) if (/\d/.test(formatted[pos++])) seen++;
  } else if (formatted.startsWith('-') && before.includes('-')) pos = 1;
  if (/[.,]$/.test(before) && pos < formatted.length && /[^\d-]/.test(formatted[pos])) pos++;
  return Math.min(pos, formatted.length);
}

/**
 * Kullanıcının yazdığı tutar: hem "1.250,50" hem "1,250.50" kabul edilir.
 * Tek ayraç varsa dilin ondalık ayracı belirleyicidir; 3 haneli gruplar binlik sayılır.
 */
export function parseLocaleNumber(raw: string, locale: Locale, maxDecimals = 2, format: NumberFormatId = inputFormat): number | null {
  const s = raw.replace(/[\s  ₺$€£¥'’]/g, '');
  if (!s) return null;
  const dec = numberSeparators(locale, format).decimal;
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
