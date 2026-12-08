import type { ISODate } from './dates.ts';
import type { MessageKey, Translate } from './i18n/translate.ts';

const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const df = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const wf = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', timeZone: 'UTC' });
const utc = (d: ISODate) => new Date(`${d}T00:00:00Z`);

const nf2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Seçilebilen para birimleri (TCMB'nin kur yayımladıkları); ilk sıradakiler en çok kullanılanlar */
export const currencies: { code: string; name: MessageKey; symbol?: string }[] = [
  { code: 'TRY', name: 'currency.TRY', symbol: '₺' },
  { code: 'USD', name: 'currency.USD', symbol: '$' },
  { code: 'EUR', name: 'currency.EUR', symbol: '€' },
  { code: 'GBP', name: 'currency.GBP', symbol: '£' },
  { code: 'CHF', name: 'currency.CHF' },
  { code: 'JPY', name: 'currency.JPY', symbol: '¥' },
  { code: 'CAD', name: 'currency.CAD' },
  { code: 'AUD', name: 'currency.AUD' },
  { code: 'SAR', name: 'currency.SAR' },
  { code: 'AED', name: 'currency.AED' },
  { code: 'QAR', name: 'currency.QAR' },
  { code: 'KWD', name: 'currency.KWD' },
  { code: 'AZN', name: 'currency.AZN' },
  { code: 'RUB', name: 'currency.RUB' },
  { code: 'CNY', name: 'currency.CNY' },
  { code: 'DKK', name: 'currency.DKK' },
  { code: 'SEK', name: 'currency.SEK' },
  { code: 'NOK', name: 'currency.NOK' },
  { code: 'RON', name: 'currency.RON' },
  { code: 'KZT', name: 'currency.KZT' },
  { code: 'KRW', name: 'currency.KRW' },
  { code: 'PKR', name: 'currency.PKR' },
];
export const BASE_CURRENCY = 'TRY';

/** "$", "€" ya da kod ("CHF") */
export const currencySymbol = (code: string) => currencies.find((c) => c.code === code)?.symbol ?? code;
/** "USD · Amerikan doları" */
export const currencyLabel = (code: string, t: Translate) => {
  const c = currencies.find((x) => x.code === code);
  return c ? `${c.code} · ${t(c.name)}` : code;
};

/** TL tam sayıya yuvarlanır; döviz kuruşuyla (1.250,5 $) gösterilir */
export const money = (n: number, currency: string = BASE_CURRENCY) =>
  currency === BASE_CURRENCY ? `${nf.format(Math.round(n))} ₺` : `${nf2.format(n)} ${currencySymbol(currency)}`;
export const shortDate = (d: ISODate) => df.format(utc(d));
export const weekday = (d: ISODate) => wf.format(utc(d));

/** Cihazın yerel saatine göre bugünün tarihi */
export function todayISO(now = new Date()): ISODate {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** "12 Ara Cumartesi → 14 Ara Pazartesi" */
export const shiftNote = (original: ISODate, due: ISODate) =>
  `${shortDate(original)} ${weekday(original)} → ${shortDate(due)} ${weekday(due)}`;

const daySuffix = ['u', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'];
/** "ayın 12'si", "ayın 1'i", "ayın 30'u" */
export function dayOfMonth(n: number): string {
  const s = n % 10 === 0 ? ({ 10: 'u', 20: 'si', 30: 'u' } as Record<number, string>)[n] ?? 'u' : daySuffix[n % 10];
  return `${n}'${s}`;
}
