import type { ISODate } from './dates.ts';

const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const df = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const wf = new Intl.DateTimeFormat('tr-TR', { weekday: 'long', timeZone: 'UTC' });
const utc = (d: ISODate) => new Date(`${d}T00:00:00Z`);

export const money = (n: number) => `${nf.format(Math.round(n))} ₺`;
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
