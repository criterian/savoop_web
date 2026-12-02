/**
 * Tek akışta transfer ve ödeme: bir nakit / vadesiz / vadeli hesaptan
 * başka bir hesaba, kredi kartına, kredi taksitine ya da kişisel borca.
 */
import { addTransfer } from './accounts.ts';
import type { ISODate } from './dates.ts';
import { formatDateTR, optionalTime, parseAmount, parseDateTR, withEntryTime, type FieldErrors } from './entries.ts';
import { BASE_CURRENCY } from './format.ts';
import { addDebtPayment } from './loans.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

export type TransferTargetKind = 'account' | 'card' | 'loan' | 'debt';

export const transferTargetGroup: Record<TransferTargetKind, string> = {
  account: 'Hesaba aktar',
  card: 'Kredi kartı borcunu öde',
  loan: 'Kredi taksiti öde',
  debt: 'Kişiye borç öde',
};

export interface TransferTarget {
  kind: TransferTargetKind;
  id: string;
  name: string;
  detail: string | null;
  /** hesapta bakiye; kartta en yakın ekstrenin kalanı; kredide sıradaki taksit; borçta kalan */
  amount: number | null;
  due_date: ISODate | null;
  /** hesap ve kişisel borçta döviz olabilir; kart ve kredi TL */
  currency: string;
}

export const targetKey = (t: Pick<TransferTarget, 'kind' | 'id'>) => `${t.kind}:${t.id}`;

export async function fetchTransferTargets(db: Db, budgetId: string, today: ISODate): Promise<TransferTarget[]> {
  const { data, error } = await db.rpc('transfer_targets', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as TransferTarget[]).map((t) => ({ ...t, amount: t.amount == null ? null : Number(t.amount) }));
}

/** Kaynak olabilecek hesaplar (nakit, vadesiz, vadeli) */
export const transferSources = (targets: TransferTarget[]) => targets.filter((t) => t.kind === 'account');

export interface UnifiedTransferForm {
  fromId: string | null;
  target: string | null; // targetKey
  amount: string;
  /** para birimleri farklı hesaplar arasında: karşı hesaba geçen tutar */
  counterAmount: string;
  date: string;
  time: string; // SS:DD, boş olabilir
  description: string;
}

export const emptyUnifiedTransfer = (today: ISODate, fromId: string | null = null, target: string | null = null, time = ''): UnifiedTransferForm => ({
  fromId, target, amount: '', counterAmount: '', date: formatDateTR(today), time, description: '',
});

/** Kaynak ile hedefin para birimi farklıysa (yalnızca hesaplar arası transferde) karşı tutar istenir */
export function needsCounterAmount(from: TransferTarget | undefined, target: TransferTarget | undefined): boolean {
  return !!from && !!target && target.kind === 'account' && from.currency !== target.currency;
}

/**
 * Hedef seçilince ödenecek tutar önerilir (hesap transferinde boş kalır).
 * Kaynağın para birimi hedefinkinden farklıysa (TL hesaptan döviz kredisi) boş kalır; sunucu güncel karşılığı kullanır.
 */
export function suggestAmount(t: TransferTarget | undefined, fromCurrency?: string): string {
  if (!t || t.kind === 'account' || t.amount == null || t.amount <= 0) return '';
  if (fromCurrency && fromCurrency !== t.currency) return '';
  return String(Math.round(t.amount * 100) / 100).replace('.', ',');
}

export interface UnifiedTransferInput {
  fromId: string;
  target: TransferTarget;
  /** kredi taksitinde boşsa taksit tutarı */
  amount: number | null;
  /** farklı para birimli hesaba transferde karşı hesaba geçen tutar */
  counterAmount: number | null;
  date: ISODate;
  time: string | null;
  description: string | null;
}

export function validateUnifiedTransfer(f: UnifiedTransferForm, targets: TransferTarget[]): Result<UnifiedTransferInput, keyof UnifiedTransferForm> {
  const errors: FieldErrors<keyof UnifiedTransferForm> = {};
  const target = targets.find((t) => targetKey(t) === f.target);
  const from = targets.find((t) => t.kind === 'account' && t.id === f.fromId);
  if (!f.fromId) errors.fromId = 'Paranın çıktığı hesabı seç.';
  if (!target) errors.target = 'Paranın gideceği yeri seç.';
  else if (target.kind === 'account' && target.id === f.fromId) errors.target = 'İki farklı hesap seç.';
  else if (from && target.kind === 'card' && from.currency !== BASE_CURRENCY) {
    errors.fromId = 'Kart borcu TL hesabından ödenir.';
  } else if (from && target.kind === 'loan' && from.currency !== BASE_CURRENCY && from.currency !== target.currency) {
    errors.fromId = target.currency === BASE_CURRENCY ? 'Kredi taksiti TL hesabından ödenir.' : `Taksit TL ya da ${target.currency} hesabından ödenir.`;
  } else if (from && target.kind === 'debt' && from.currency !== target.currency) {
    errors.fromId = `Bu borç ${target.currency}; aynı para biriminde bir hesap seç.`;
  }
  let counterAmount: number | null = null;
  if (needsCounterAmount(from, target)) {
    counterAmount = parseAmount(f.counterAmount);
    if (counterAmount == null || counterAmount <= 0) errors.counterAmount = `${target!.name} hesabına geçen ${target!.currency} tutarını yaz.`;
  }
  let amount: number | null = null;
  if (f.amount.trim()) {
    amount = parseAmount(f.amount);
    if (amount == null || amount <= 0) errors.amount = 'Tutarı rakamla yaz (ör. 2.000).';
  } else if (target?.kind !== 'loan') errors.amount = 'Tutarı yaz.';
  if (target && amount != null && target.kind === 'debt' && target.amount != null && amount > target.amount + 0.005) {
    errors.amount = 'Kalan borçtan fazla olamaz.';
  }
  const date = parseDateTR(f.date);
  if (!date) errors.date = 'Tarihi GG.AA.YYYY biçiminde yaz.';
  const t = optionalTime(f.time);
  if (t.error) errors.time = t.error;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { fromId: f.fromId!, target: target!, amount, counterAmount, date: date!, time: t.time, description: f.description.trim() || null } };
}

/** Hedefe göre doğru işlemi yapar; kullanıcıya gösterilecek kısa sonucu döner */
export async function executeTransfer(db: Db, t: UnifiedTransferInput): Promise<string> {
  const { target } = t;
  if (target.kind === 'account') {
    await addTransfer(db, { fromId: t.fromId, toId: target.id, amount: t.amount!, date: t.date, time: t.time, description: t.description, counterAmount: t.counterAmount });
    return `${target.name} hesabına aktarıldı.`;
  }
  if (target.kind === 'card') {
    const { error } = await withEntryTime(db.rpc('pay_card', { p_card: target.id, p_amount: t.amount, p_paid_on: t.date, p_from_account: t.fromId }), t.time);
    if (error) throw new Error(error.message);
    return `${target.name} kartına ödeme işlendi.`;
  }
  if (target.kind === 'loan') {
    const { error } = await withEntryTime(db.rpc('pay_loan_installment', { p_loan: target.id, p_from_account: t.fromId, p_paid_on: t.date, p_amount: t.amount }), t.time);
    if (error) throw new Error(error.message);
    return `${target.name} taksiti ödendi olarak işlendi.`;
  }
  await addDebtPayment(db, target.id, t.amount!, t.date, t.fromId, t.time);
  return `${target.name} borcuna ödeme işlendi.`;
}
