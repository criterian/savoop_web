/**
 * Tek akışta transfer ve ödeme: bir nakit / vadesiz / vadeli hesaptan
 * başka bir hesaba, kredi kartına, kredi taksitine ya da kişisel borca.
 */
import { addTransfer } from './accounts.ts';
import type { ISODate } from './dates.ts';
import {
  cardPaymentOptions, deleteTransaction, formatDateTR, optionalTime, parseAmount, parseDateTR, resetOccurrence, withEntryTime, type FieldErrors, type StatementRow,
} from './entries.ts';
import { BASE_CURRENCY } from './format.ts';
import { addDebtPayment } from './loans.ts';
import { inputNumber, parseLocaleNumber, type Format } from './i18n/format.ts';
import { msg, type MessageKey, type Msg, type Translate } from './i18n/translate.ts';
import type { TransactionListRow } from './reports.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

export type TransferTargetKind = 'account' | 'card' | 'loan' | 'debt';

export const transferTargetGroupKey: Record<TransferTargetKind, MessageKey> = {
  account: 'transfer.group.account',
  card: 'transfer.group.card',
  loan: 'transfer.group.loan',
  debt: 'transfer.group.debt',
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

/** Vadesiz hesap mı (varsayılan kaynak); eski sunucu sürümü Türkçe etiket döndürür */
export const isBankTarget = (t: Pick<TransferTarget, 'kind' | 'detail'>) => t.kind === 'account' && (t.detail === 'bank' || t.detail === 'Vadesiz');

export const isPartyTarget = (t: Pick<TransferTarget, 'kind' | 'detail'>) => t.kind === 'account' && (t.detail === 'party' || t.detail === 'Cari');

/** Hedefler türüne göre başlıklar altında; cariler hesaplardan hemen sonra kendi başlığında. Kaynak hesap hedef olamaz. */
export function transferGroups(kinds: TransferTargetKind[], targets: TransferTarget[], fromId: string | null): { label: MessageKey; list: TransferTarget[] }[] {
  return kinds.flatMap((k) => {
    const list = targets.filter((x) => x.kind === k && !(k === 'account' && x.id === fromId));
    const parties = list.filter(isPartyTarget);
    return [{ label: transferTargetGroupKey[k], list: list.filter((x) => !isPartyTarget(x)) }, { label: 'transfer.group.party' as MessageKey, list: parties }];
  }).filter((g) => g.list.length);
}

/**
 * Hedefin kısa açıklaması. Sunucu dilden bağımsız kod döndürür (hesap türü, kartta toplam borç tutarı);
 * eski sürümün Türkçe etiketleri de tanınır.
 */
export function transferDetail(x: TransferTarget, { t, f }: { t: Translate; f: Format }): string {
  const d = x.detail ?? '';
  switch (x.kind) {
    case 'account':
      return t(d === 'cash' || d === 'Nakit' ? 'transfer.detail.cash' : isBankTarget(x) ? 'transfer.detail.bank' : isPartyTarget(x) ? 'transfer.detail.party' : 'transfer.detail.savings');
    case 'card': {
      if (/^-?\d+(\.\d+)?$/.test(d)) return t('transfer.detail.cardTotal', { amount: f.money(Number(d), x.currency) });
      if (!d.startsWith('Toplam borç ')) return d;
      // Eski biçim: sunucu tutarı Türkçe yazıyor ("Toplam borç 1.250,50 ₺"); kullanıcının diline ve kartın para birimine çevrilir
      const n = parseLocaleNumber(d.slice(12), 'tr', 2, 'auto');
      return t('transfer.detail.cardTotal', { amount: n == null ? d.slice(12) : f.money(n, x.currency) });
    }
    case 'loan':
      return t('transfer.detail.nextInstallment');
    default:
      return t('transfer.detail.remaining');
  }
}

/** Kaynak olabilecek hesaplar (nakit, vadesiz, vadeli, cari: borcumu o ödedi) */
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
 * Kartta kesilmiş ekstrelerin toplamı önerilir (statements verilmediyse en yakın ekstre).
 * Kaynağın para birimi hedefinkinden farklıysa (TL hesaptan döviz kredisi) boş kalır; sunucu güncel karşılığı kullanır.
 */
export function suggestAmount(t: TransferTarget | undefined, fromCurrency?: string, statements: StatementRow[] = []): string {
  const amount = (t?.kind === 'card' ? cardPaymentOptions(statements, t.id)[0]?.amount : null) ?? t?.amount;
  if (!t || t.kind === 'account' || amount == null || amount <= 0) return '';
  if (fromCurrency && fromCurrency !== t.currency) return '';
  return inputNumber(Math.round(amount * 100) / 100);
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
  if (!f.fromId) errors.fromId = msg('validation.fromAccount');
  if (!target) errors.target = msg('validation.transferTarget');
  else if (target.kind === 'account' && target.id === f.fromId) errors.target = msg('validation.differentAccounts');
  else if (from && target.kind === 'card' && from.currency !== BASE_CURRENCY) {
    errors.fromId = msg('validation.cardFromBase');
  } else if (from && target.kind === 'loan' && from.currency !== BASE_CURRENCY && from.currency !== target.currency) {
    errors.fromId = target.currency === BASE_CURRENCY ? msg('validation.loanFromBase') : msg('validation.installmentFromBaseOr', { currency: target.currency });
  } else if (from && target.kind === 'debt' && from.currency !== target.currency) {
    errors.fromId = msg('validation.debtSameCurrency', { currency: target.currency });
  }
  let counterAmount: number | null = null;
  if (needsCounterAmount(from, target)) {
    counterAmount = parseAmount(f.counterAmount);
    if (counterAmount == null || counterAmount <= 0) errors.counterAmount = msg('validation.counterAmount', { name: target!.name, currency: target!.currency });
  }
  let amount: number | null = null;
  if (f.amount.trim()) {
    amount = parseAmount(f.amount);
    if (amount == null || amount <= 0) errors.amount = msg('validation.transferAmount');
  } else if (target?.kind !== 'loan') errors.amount = msg('validation.amountRequired');
  if (target && amount != null && target.kind === 'debt' && target.amount != null && amount > target.amount + 0.005) {
    errors.amount = msg('validation.overRemainingDebt');
  }
  const date = parseDateTR(f.date);
  if (!date) errors.date = msg('validation.date');
  const t = optionalTime(f.time);
  if (t.error) errors.time = t.error;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { fromId: f.fromId!, target: target!, amount, counterAmount, date: date!, time: t.time, description: f.description.trim() || null } };
}

/** Hedefe göre doğru işlemi yapar; kullanıcıya gösterilecek kısa sonucu döner */
export async function executeTransfer(db: Db, t: UnifiedTransferInput): Promise<Msg> {
  const { target } = t;
  if (target.kind === 'account') {
    await addTransfer(db, { fromId: t.fromId, toId: target.id, amount: t.amount!, date: t.date, time: t.time, description: t.description, counterAmount: t.counterAmount });
    return msg('transfer.done.account', { name: target.name });
  }
  if (target.kind === 'card') {
    const { error } = await withEntryTime(db.rpc('pay_card', { p_card: target.id, p_amount: t.amount, p_paid_on: t.date, p_from_account: t.fromId }), t.time);
    if (error) throw new Error(error.message);
    return msg('transfer.done.card', { name: target.name });
  }
  if (target.kind === 'loan') {
    const { error } = await withEntryTime(db.rpc('pay_loan_installment', { p_loan: target.id, p_from_account: t.fromId, p_paid_on: t.date, p_amount: t.amount }), t.time);
    if (error) throw new Error(error.message);
    return msg('transfer.done.loan', { name: target.name });
  }
  await addDebtPayment(db, target.id, t.amount!, t.date, t.fromId, t.time);
  return msg('transfer.done.debt', { name: target.name });
}

// ---------------------------------------------------------------- kayıtlı transfer ve kart ödemesi

export interface TransferRecord {
  id: string;
  kind: 'transfer' | 'card_payment';
  account_id: string;
  counter_account_id: string;
  amount: number;
  counter_amount: number | null;
  description: string | null;
  occurred_on: ISODate;
  occurred_time: string | null;
}

export async function fetchTransfer(db: Db, id: string): Promise<TransferRecord> {
  const { data, error } = await db.from('transactions')
    .select('id, kind, account_id, counter_account_id, amount, counter_amount, description, occurred_on, occurred_time').eq('id', id).single();
  if (error) throw new Error(error.message);
  return { ...data, amount: Number(data.amount), counter_amount: data.counter_amount == null ? null : Number(data.counter_amount) };
}

/** Düzenleme formunun hedefleri: transferde hesaplar; kart ödemesinde kaynak hesaplar ve (borcu bitmiş olsa da) ödenen kart */
export function transferEditTargets(r: TransferRecord, cardName: string, targets: TransferTarget[]): TransferTarget[] {
  const accounts = transferSources(targets);
  return r.kind === 'transfer' ? accounts
    : [...accounts, { kind: 'card', id: r.counter_account_id, name: cardName, detail: null, amount: null, due_date: null, currency: BASE_CURRENCY }];
}

export const transferFormOf = (r: TransferRecord): UnifiedTransferForm => ({
  fromId: r.account_id,
  target: targetKey({ kind: r.kind === 'transfer' ? 'account' : 'card', id: r.counter_account_id }),
  amount: inputNumber(r.amount),
  counterAmount: r.counter_amount == null ? '' : inputNumber(r.counter_amount),
  date: formatDateTR(r.occurred_on),
  time: r.occurred_time?.slice(0, 5) ?? '',
  description: r.description ?? '',
});

/** Ödenen kart değiştirilemez; ekstrenin durumu sunucuda yeniden belirlenir */
export async function updateTransfer(db: Db, id: string, v: UnifiedTransferInput): Promise<void> {
  const { error } = await db.rpc('update_transfer', {
    p_id: id, p_amount: v.amount, p_occurred_on: v.date, p_from: v.fromId, p_to: v.target.kind === 'account' ? v.target.id : null,
    p_counter_amount: v.counterAmount, p_description: v.description, p_occurred_time: v.time,
  });
  if (error) throw new Error(error.message);
}

/** İşlem listesindeki satırı türüne göre siler; düzenli kayıtta tekrar beklenen haline döner */
export async function removeListedTransaction(db: Db, r: Pick<TransactionListRow, 'id' | 'kind' | 'recurring_kind'>): Promise<void> {
  if (r.recurring_kind) return resetOccurrence(db, r.id);
  if (r.kind !== 'transfer' && r.kind !== 'card_payment') return deleteTransaction(db, r.id);
  const { error } = await db.rpc('delete_transfer', { p_id: r.id });
  if (error) throw new Error(error.message);
}

export const removeWarningKey = (r: Pick<TransactionListRow, 'kind' | 'recurring_kind'>): MessageKey =>
  r.recurring_kind ? 'deleteButton.warning.occurrence'
    : r.kind === 'transfer' ? 'deleteButton.warning.transfer'
      : r.kind === 'card_payment' ? 'deleteButton.warning.cardPayment' : 'deleteButton.warning.transaction';
