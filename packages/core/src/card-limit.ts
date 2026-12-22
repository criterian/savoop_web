// Ortak kart limiti: aynı bankanın birden fazla kartı tek limiti kullanabilir (limit_group).
// Kalan limit tahminidir: ödenmemiş ekstreler, bu dönemin harcamaları ve ekstreye girmemiş taksitlerin tamamı
// limiti paylaşan bütün kartlar için düşülür.

import type { CardDebt } from './card-debt.ts';
import type { CardSummary } from './api.ts';
import { resolveBank, type Bank } from './banks.ts';
import type { ISODate } from './dates.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };

export async function fetchCardDebts(db: Db, budgetId: string, today: ISODate): Promise<Record<string, CardDebt>> {
  const { data, error } = await db.rpc('card_debts', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return Object.fromEntries((data as {
    card_id: string; debt: number; installment_debt: number; entered_debt: number | null; entered_on: ISODate | null; included_installments: number;
  }[]).map((r) => [r.card_id, {
    debt: Number(r.debt), installments: Number(r.installment_debt), entered: r.entered_debt == null ? null : Number(r.entered_debt),
    enteredOn: r.entered_on, included: Number(r.included_installments),
  }]));
}

/** Kartla aynı limiti kullanan bütün kartlar (kendisi dahil) */
export const cardsOnLimit = (cards: CardSummary[], card: CardSummary): CardSummary[] =>
  card.limit_group ? cards.filter((c) => c.limit_group === card.limit_group) : [card];

export interface CardLimitInfo {
  limit: number | null;
  /** limiti kullanan kart sayısı; 1: kendi limiti */
  cardCount: number;
  /** limiti kullanan kartların toplam borcu */
  used: number;
  /** tahmini kalan; limit girilmediyse null */
  remaining: number | null;
}

export function cardLimitInfo(cards: CardSummary[], debts: Record<string, CardDebt>, card: CardSummary): CardLimitInfo {
  const group = cardsOnLimit(cards, card);
  const cents = group.reduce((sum, c) => sum + Math.round((debts[c.id]?.debt ?? 0) * 100), 0);
  return {
    limit: card.credit_limit, cardCount: group.length, used: cents / 100,
    remaining: card.credit_limit == null ? null : (Math.round(card.credit_limit * 100) - cents) / 100,
  };
}

/** Paylaşılabilecek bir limit: tek kart ya da limiti zaten paylaşan kartlar */
export interface LimitOption {
  /** gruptaki ilk kart; share_card_limit'e bu verilir */
  cardId: string;
  names: string[];
  limit: number | null;
  sameBank: boolean;
}

/** Formdaki kart için seçenekler; aynı bankanınkiler (seçilen ya da addan bulunan banka), içlerinde de limiti girilmiş olanlar başta */
export function limitOptions(cards: CardSummary[], banks: Bank[], self: { id?: string; name: string; bank_code?: string | null }): LimitOption[] {
  const bank = resolveBank(banks, self)?.code;
  const others = cards.filter((c) => c.id !== self.id);
  const out: LimitOption[] = [];
  for (const c of others) {
    const group = cardsOnLimit(others, c);
    if (group[0]!.id !== c.id) continue;
    out.push({
      cardId: c.id, names: group.map((x) => x.name), limit: c.credit_limit,
      sameBank: !!bank && group.some((x) => resolveBank(banks, x)?.code === bank),
    });
  }
  const rank = (o: LimitOption) => (o.sameBank ? 0 : 2) + (o.limit == null ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b));
}

/** Kartın şu an limitini paylaştığı seçeneğin cardId'si; kendi limitiyse null */
export const sharedLimitWith = (cards: CardSummary[], card: CardSummary | null | undefined): string | null =>
  (card?.limit_group && cards.find((c) => c.id !== card.id && c.limit_group === card.limit_group)?.id) || null;

/** Yeni ortak yapılan kartta tutar boş bırakıldıysa ortak limitin tutarı kullanılır (yoksa diğer kartlarınki silinirdi) */
export const limitToSave = (options: LimitOption[], withCard: string | null, was: string | null, entered: number | null): number | null =>
  entered ?? (withCard && withCard !== was ? options.find((o) => o.cardId === withCard)?.limit ?? null : null);

/**
 * Limiti başka kartla ortak yapar (withCard) ya da ayırır (null).
 * Kart düzenlenirken updateCard'dan önce çağrılır: yoksa yeni tutar eski gruptaki kartlara da yazılır.
 */
export async function shareCardLimit(db: Db, cardId: string, withCard: string | null, limit: number | null): Promise<void> {
  const { error } = await db.rpc('share_card_limit', { p_card: cardId, p_with: withCard, p_limit: limit });
  if (error) throw new Error(error.message);
}
