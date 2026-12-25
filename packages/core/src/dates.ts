/**
 * Veritabanındaki tarih kurallarının TypeScript karşılığı (supabase/migrations/*_init.sql).
 * Çevrimdışıyken anında önizleme için kullanılır; sunucu her zaman esastır.
 * Tarihler 'YYYY-MM-DD' metni olarak taşınır, saat dilimi sorunu olmasın diye UTC ile hesaplanır.
 */
export type ISODate = string;

/** Tam gün resmî tatiller (arife / yarım gün buraya girmez, ödeme kaydırmaz). */
export type HolidaySet = ReadonlySet<ISODate>;

const toDate = (d: ISODate) => new Date(`${d}T00:00:00Z`);
const toISO = (d: Date): ISODate => d.toISOString().slice(0, 10);

export function addDays(d: ISODate, n: number): ISODate {
  const x = toDate(d);
  x.setUTCDate(x.getUTCDate() + n);
  return toISO(x);
}

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Ayda olmayan günü (ör. 31) ayın son gününe sabitler. m: 1–12 */
export function clampDay(y: number, m: number, day: number): ISODate {
  return toISO(new Date(Date.UTC(y, m - 1, Math.min(day, daysInMonth(y, m)))));
}

function shiftMonth(y: number, m: number, n: number): [number, number] {
  const i = y * 12 + (m - 1) + n;
  return [Math.floor(i / 12), (i % 12) + 1];
}

const ym = (d: ISODate): [number, number] => [Number(d.slice(0, 4)), Number(d.slice(5, 7))];

/** Hafta sonu veya tam gün tatilse bir sonraki iş günü. */
export function nextBusinessDay(d: ISODate, holidays: HolidaySet): ISODate {
  let x = d;
  for (;;) {
    const dow = toDate(x).getUTCDay(); // 0 Pazar, 6 Cumartesi
    if (dow !== 0 && dow !== 6 && !holidays.has(x)) return x;
    x = addDays(x, 1);
  }
}

/** Ay devir gününe göre tarihin içinde bulunduğu bütçe dönemi. */
export function budgetPeriod(startDay: number, d: ISODate): { start: ISODate; end: ISODate } {
  const [y, m] = ym(d);
  const thisStart = clampDay(y, m, startDay);
  const start = d >= thisStart ? thisStart : clampDay(...shiftMonth(y, m, -1), startDay);
  const next = clampDay(...shiftMonth(...ym(start), 1), startDay);
  return { start, end: addDays(next, -1) };
}

export interface CardRules {
  dueDay: number;
  /** Boşsa kesim = kaydırılmamış son ödeme − statementOffsetDays */
  statementDay?: number | null;
  statementOffsetDays?: number;
}

export interface CardCycle {
  statementDate: ISODate;
  originalDueDate: ISODate;
  dueDate: ISODate;
}

/** Son ödemesi verilen ayda olan döngü. Kesim tatilden etkilenmez. */
export function cardCycleForDueMonth(card: CardRules, y: number, m: number, holidays: HolidaySet): CardCycle {
  const originalDueDate = clampDay(y, m, card.dueDay);
  const dueDate = nextBusinessDay(originalDueDate, holidays);
  let statementDate: ISODate;
  if (card.statementDay == null) {
    statementDate = addDays(originalDueDate, -(card.statementOffsetDays ?? 10));
  } else {
    statementDate = clampDay(y, m, card.statementDay);
    if (statementDate >= originalDueDate) statementDate = clampDay(...shiftMonth(y, m, -1), card.statementDay);
  }
  return { statementDate, originalDueDate, dueDate };
}

/**
 * Bir harcamanın düştüğü ekstre: kesim tarihi harcama gününe eşit veya sonra olan ilk döngü.
 * shift: ertelemeli taksit için N döngü sonrası.
 */
export function cardCycleForDate(
  card: CardRules,
  d: ISODate,
  holidays: HolidaySet,
  shift = 0,
): CardCycle & { periodStart: ISODate } {
  let [y, m] = ym(d);
  for (let i = 0; i <= 3; i++) {
    const c = cardCycleForDueMonth(card, ...shiftMonth(y, m, i), holidays);
    if (c.statementDate >= d) {
      [y, m] = shiftMonth(y, m, i + shift);
      break;
    }
  }
  const cycle = cardCycleForDueMonth(card, y, m, holidays);
  const prev = cardCycleForDueMonth(card, ...shiftMonth(y, m, -1), holidays);
  return { ...cycle, periodStart: addDays(prev.statementDate, 1) };
}

/** Cihazın o anki saati, SS:DD (yeni kayıtların varsayılan saati) */
export function nowTime(d = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
