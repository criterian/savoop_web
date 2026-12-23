// "Bugün hangi kartı kullanayım?": bugün yapılacak harcamanın son ödeme günü en geç olan kart.
// Hesap kesimi yeni geçen kart öne çıkar. Kesim gününde yapılan harcama o günkü ekstreye girer (cardCycleForDate).

import type { CardSummary } from './api.ts';
import type { CardDebt } from './card-debt.ts';
import { cardLimitInfo } from './card-limit.ts';
import { cardCycleForDate, type HolidaySet, type ISODate } from './dates.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

/** Ülkenin bugünden sonraki tam gün tatilleri (son ödeme günü bunlara denk gelirse kayar) */
export async function fetchHolidays(db: Db, country: string, from: ISODate): Promise<HolidaySet> {
  const { data, error } = await db.from('holidays').select('day').eq('country', country).eq('kind', 'full').gte('day', from);
  if (error) throw new Error(error.message);
  return new Set((data as { day: ISODate }[]).map((r) => r.day));
}

export interface CardFloat {
  card: CardSummary;
  statementDate: ISODate;
  dueDate: ISODate;
  /** bugünden son ödeme gününe kalan gün */
  days: number;
  /** tahmini kalan limit; limit girilmediyse null */
  remaining: number | null;
}

/** Bugünkü harcama için kartlar, vadesi en uzun olan başta; eşitlikte kalan limiti çok olan. Limiti dolmuş kart girmez. */
export function cardFloats(cards: CardSummary[], debts: Record<string, CardDebt>, holidays: HolidaySet, today: ISODate): CardFloat[] {
  return cards
    .filter((c) => c.due_day > 0)
    .map((card) => {
      const { statementDate, dueDate } = cardCycleForDate({ dueDay: card.due_day, statementDay: card.statement_day }, today, holidays);
      return {
        card, statementDate, dueDate,
        days: Math.round((Date.parse(dueDate) - Date.parse(today)) / 86_400_000),
        remaining: cardLimitInfo(cards, debts, card).remaining,
      };
    })
    .filter((x) => x.remaining == null || x.remaining > 0)
    .sort((a, b) => b.days - a.days || (b.remaining ?? 0) - (a.remaining ?? 0));
}
