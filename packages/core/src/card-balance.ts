// Kartın güncel borcu: kart uygulamaya eklenmeden önce oluşmuş borç.
// · Son kesilen ekstrenin bankadaki tutarı (ödenmediyse) ve isteğe bağlı asgari tutarı
// · Toplam borç (bankanın gösterdiği güncel borç). Ekstrenin ödenmemiş kısmı çıkarılır, kalanı
//   bu dönemin ekstresine "devreden" olarak yazılır ve harcama sayılmaz.

import type { ISODate } from './dates.ts';
import { amountText, parseAmount, type FieldErrors } from './entries.ts';
import { msg } from './i18n/translate.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };

export interface CardBalance {
  last_statement_date: ISODate;
  last_due_date: ISODate;
  last_total: number | null;
  last_min: number | null;
  last_paid: number;
  open_statement_date: ISODate;
  open_due_date: ISODate;
  open_carried: number | null;
}

export interface CardBalanceForm {
  lastTotal: string;
  lastMin: string;
  /** bankadaki toplam borç (ekstre dahil) */
  total: string;
}
export const emptyCardBalanceForm: CardBalanceForm = { lastTotal: '', lastMin: '', total: '' };

/** Veritabanına giden biçim: open, toplam borçtan ekstrenin ödenmemiş kısmı çıkarılarak bulunur */
export interface CardBalanceInput {
  lastTotal: number | null;
  lastMin: number | null;
  open: number | null;
}

/** Formda bir tutar girildi mi (yeni kartta gereksiz istek atmamak için) */
export const hasCardBalance = (b: CardBalanceInput) => b.lastTotal != null || b.open != null;

/** lastPaid: kesilmiş ekstreye uygulamada kaydedilmiş ödeme (toplam borçta artık yer almaz) */
export function validateCardBalance(
  f: CardBalanceForm, lastPaid = 0,
): { ok: true; value: CardBalanceInput } | { ok: false; errors: FieldErrors<keyof CardBalanceForm> } {
  const errors: FieldErrors<keyof CardBalanceForm> = {};
  const read = (k: keyof CardBalanceForm) => {
    if (!f[k].trim()) return null;
    const n = parseAmount(f[k]);
    if (n == null || n < 0) errors[k] = msg('validation.amount');
    return n == null || n <= 0 ? null : n;
  };
  const lastTotal = read('lastTotal');
  const lastMin = read('lastMin');
  const total = read('total');
  if (lastMin != null && !errors.lastMin) {
    if (lastTotal == null) errors.lastMin = msg('validation.cardMinNeedsTotal');
    else if (lastMin > lastTotal) errors.lastMin = msg('validation.cardMinTooHigh');
  }
  // toplam borcun içindeki ekstre kısmı: ekstre tutarı − uygulamada kaydedilen ödeme
  const statementPart = Math.max((lastTotal ?? 0) - lastPaid, 0);
  let open: number | null = null;
  if (total != null && !errors.total) {
    const rest = Math.round((total - statementPart) * 100) / 100;
    if (rest < 0) errors.total = msg('validation.cardTotalTooLow');
    else open = rest > 0 ? rest : null;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { lastTotal, lastMin, open } };
}

export async function fetchCardBalance(db: Db, cardId: string): Promise<CardBalance | null> {
  const { data, error } = await db.rpc('card_balance', { p_card: cardId });
  if (error) throw new Error(error.message);
  const r = (data as CardBalance[] | null)?.[0];
  if (!r) return null;
  const n = (v: unknown) => (v == null ? null : Number(v));
  return { ...r, last_total: n(r.last_total), last_min: n(r.last_min), last_paid: Number(r.last_paid ?? 0), open_carried: n(r.open_carried) };
}

/** Toplam borç = ekstrenin ödenmemiş kısmı + bu döneme yazılan tutar (uygulamaya girilen harcamalar hariç) */
export function cardBalanceFormFrom(b: CardBalance | null): CardBalanceForm {
  if (!b || (b.last_total == null && b.open_carried == null)) return emptyCardBalanceForm;
  const total = Math.max((b.last_total ?? 0) - b.last_paid, 0) + (b.open_carried ?? 0);
  return { lastTotal: amountText(b.last_total), lastMin: amountText(b.last_min), total: amountText(Math.round(total * 100) / 100) };
}

/** Boş alanlar temizlenir */
export async function saveCardBalance(db: Db, cardId: string, b: CardBalanceInput): Promise<void> {
  const { error } = await db.rpc('set_card_balance', { p_card: cardId, p_last_total: b.lastTotal, p_last_min: b.lastMin, p_open: b.open });
  if (error) throw new Error(error.message);
}
