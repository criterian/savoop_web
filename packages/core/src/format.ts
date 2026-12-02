import type { ISODate } from './dates.ts';

const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const df = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const wf = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', timeZone: 'UTC' });
const utc = (d: ISODate) => new Date(`${d}T00:00:00Z`);

const nf2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Seçilebilen para birimleri (TCMB'nin kur yayımladıkları); ilk sıradakiler en çok kullanılanlar */
export const currencies: { code: string; name: string; symbol?: string }[] = [
  { code: 'TRY', name: 'Türk lirası', symbol: '₺' },
  { code: 'USD', name: 'Amerikan doları', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'İngiliz sterlini', symbol: '£' },
  { code: 'CHF', name: 'İsviçre frangı' },
  { code: 'JPY', name: 'Japon yeni', symbol: '¥' },
  { code: 'CAD', name: 'Kanada doları' },
  { code: 'AUD', name: 'Avustralya doları' },
  { code: 'SAR', name: 'Suudi riyali' },
  { code: 'AED', name: 'BAE dirhemi' },
  { code: 'QAR', name: 'Katar riyali' },
  { code: 'KWD', name: 'Kuveyt dinarı' },
  { code: 'AZN', name: 'Azerbaycan manatı' },
  { code: 'RUB', name: 'Rus rublesi' },
  { code: 'CNY', name: 'Çin yuanı' },
  { code: 'DKK', name: 'Danimarka kronu' },
  { code: 'SEK', name: 'İsveç kronu' },
  { code: 'NOK', name: 'Norveç kronu' },
  { code: 'RON', name: 'Rumen leyi' },
  { code: 'KZT', name: 'Kazak tengesi' },
  { code: 'KRW', name: 'Güney Kore wonu' },
  { code: 'PKR', name: 'Pakistan rupisi' },
];
export const BASE_CURRENCY = 'TRY';

/** "$", "€" ya da kod ("CHF") */
export const currencySymbol = (code: string) => currencies.find((c) => c.code === code)?.symbol ?? code;
/** "USD · Amerikan doları" */
export const currencyLabel = (code: string) => {
  const c = currencies.find((x) => x.code === code);
  return c ? `${c.code} · ${c.name}` : code;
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
