/**
 * Krediler ve kişisel borç / alacak: hesaplama, doğrulama ve API.
 */
import type { ISODate } from './dates.ts';
import { attachTimes, formatDateTR, optionalTime, parseAmount, parseDateTR, parsePercent, withEntryTime, type FieldErrors } from './entries.ts';
import { BASE_CURRENCY } from './format.ts';
import { inputNumber } from './i18n/format.ts';
import { msg, type MessageKey } from './i18n/translate.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };
const n = (v: unknown) => (v == null ? 0 : Number(v));
const round2 = (x: number) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- kredi hesapları

/** Eşit taksitli kredinin aylık taksiti (r: aylık faiz, vergiler dahil) */
export function loanPayment(principal: number, r: number, months: number): number {
  if (months <= 0) return 0;
  if (r <= 0) return round2(principal / months);
  return round2((principal * r) / (1 - Math.pow(1 + r, -months)));
}

/** Taksit tutarından aylık faiz oranını bulur (bisection). Taksit × vade ≤ anapara ise 0. */
export function impliedMonthlyRate(principal: number, payment: number, months: number): number {
  if (payment * months <= principal + 0.005) return 0;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (loanPayment(principal, mid, months) > payment) hi = mid;
    else lo = mid;
  }
  return Math.round(((lo + hi) / 2) * 1e6) / 1e6;
}

/** k taksit ödendikten sonra kalan anapara */
export function remainingPrincipal(principal: number, r: number, payment: number, paid: number): number {
  if (paid <= 0) return principal;
  if (r <= 0) return Math.max(0, round2(principal - payment * paid));
  const g = Math.pow(1 + r, paid);
  return Math.max(0, round2(principal * g - (payment * (g - 1)) / r));
}

export type LoanKind = 'consumer' | 'vehicle' | 'mortgage' | 'other';
export const loanKindKey: Record<LoanKind, MessageKey> = {
  consumer: 'loans.kind.consumer', vehicle: 'loans.kind.vehicle', mortgage: 'loans.kind.mortgage', other: 'loans.kind.other',
};

export interface LoanRow {
  id: string;
  name: string;
  lender: string | null;
  kind: LoanKind;
  principal: number;
  monthly_rate: number | null;
  term_count: number;
  payment: number;
  first_due: ISODate;
  paid_count: number;
  next_due: ISODate | null;
  account_id: string | null;
  account_name: string | null;
  closed_on: ISODate | null;
  currency: string;
  /** 1 birim kredi para birimi kaç TL (TL kredide 1; kur yoksa null) */
  fx_rate: number | null;
}

/** Ekran için türetilmiş değerler: kalan taksit, kalan anapara, toplam faiz */
export function loanSummary(l: LoanRow) {
  const rate = l.monthly_rate ?? impliedMonthlyRate(l.principal, l.payment, l.term_count);
  const paid = Math.min(l.paid_count, l.term_count);
  const remainingCount = l.closed_on ? 0 : l.term_count - paid;
  return {
    rate,
    rateIsImplied: l.monthly_rate == null,
    remainingCount,
    remainingPrincipal: l.closed_on ? 0 : remainingPrincipal(l.principal, rate, l.payment, paid),
    remainingPayments: round2(remainingCount * l.payment),
    totalInterest: round2(l.payment * l.term_count - l.principal),
    progress: l.term_count ? paid / l.term_count : 0,
  };
}

export async function fetchLoans(db: Db, budgetId: string, today: ISODate): Promise<LoanRow[]> {
  const { data, error } = await db.rpc('loan_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as LoanRow[]).map((l) => ({
    ...l, principal: n(l.principal), payment: n(l.payment), monthly_rate: l.monthly_rate == null ? null : Number(l.monthly_rate),
    fx_rate: l.fx_rate == null ? null : Number(l.fx_rate),
  }));
}

export interface LoanForm {
  kind: LoanKind;
  name: string;
  lender: string;
  principal: string;
  payment: string;
  rate: string; // aylık %, vergiler dahil
  term: string;
  firstDue: string; // GG.AA.YYYY
  accountId: string | null;
  currency: string; // yalnızca eklerken seçilir
}
export const emptyLoanForm = (today: ISODate): LoanForm => ({
  kind: 'consumer', name: '', lender: '', principal: '', payment: '', rate: '', term: '', firstDue: formatDateTR(today), accountId: null,
  currency: BASE_CURRENCY,
});
const txt = (v: number | null) => (v == null ? '' : inputNumber(v));
export const loanFormFrom = (l: LoanRow): LoanForm => ({
  kind: l.kind, name: l.name, lender: l.lender ?? '', principal: txt(l.principal), payment: txt(l.payment),
  rate: l.monthly_rate == null ? '' : txt(Math.round(l.monthly_rate * 1e6) / 1e4), term: String(l.term_count),
  firstDue: formatDateTR(l.first_due), accountId: l.account_id, currency: l.currency,
});

export interface LoanInput {
  kind: LoanKind;
  name: string;
  lender: string | null;
  principal: number;
  payment: number;
  rate: number | null;
  term: number;
  firstDue: ISODate;
  accountId: string | null;
  currency: string;
}

/** Taksit ya da faizden biri yeter; ikisi de boşsa hata. Taksit boşsa faizden hesaplanır. */
/** defaultName: ad boşsa kullanılan, ör. t('loans.defaultName', { kind }) */
export function validateLoan(f: LoanForm, defaultName = 'Loan'): Result<LoanInput, keyof LoanForm> {
  const errors: FieldErrors<keyof LoanForm> = {};
  const name = f.name.trim() || defaultName;
  const principal = parseAmount(f.principal);
  if (principal == null || principal <= 0) errors.principal = msg('validation.loanPrincipal');
  const term = Number(f.term.trim());
  if (!/^\d{1,3}$/.test(f.term.trim()) || term < 1 || term > 480) errors.term = msg('validation.loanTerm');
  const rate = parsePercent(f.rate);
  if (Number.isNaN(rate)) errors.rate = msg('validation.monthlyRate');
  let payment: number | null = null;
  if (f.payment.trim()) {
    payment = parseAmount(f.payment);
    if (payment == null || payment <= 0) errors.payment = msg('validation.loanPayment');
  } else if (rate == null) {
    errors.payment = msg('validation.loanPaymentOrRate');
  }
  const firstDue = parseDateTR(f.firstDue);
  if (!firstDue) errors.firstDue = msg('validation.loanFirstDue');
  if (Object.keys(errors).length) return { ok: false, errors };
  const r = rate == null || Number.isNaN(rate) ? null : rate;
  return {
    ok: true,
    value: {
      kind: f.kind, name, lender: f.lender.trim() || null, principal: principal!, term,
      payment: payment ?? loanPayment(principal!, r ?? 0, term), rate: r, firstDue: firstDue!, accountId: f.accountId,
      currency: f.currency || BASE_CURRENCY,
    },
  };
}

export async function addLoan(db: Db, budgetId: string, l: LoanInput): Promise<string> {
  const { data, error } = await db.rpc('add_loan', {
    p_budget: budgetId, p_name: l.name, p_principal: l.principal, p_payment: l.payment, p_term: l.term,
    p_first_due: l.firstDue, p_monthly_rate: l.rate, p_lender: l.lender, p_kind: l.kind, p_account: l.accountId,
    p_currency: l.currency,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function updateLoan(db: Db, loanId: string, l: LoanInput): Promise<void> {
  const { error } = await db.rpc('update_loan', {
    p_loan: loanId, p_name: l.name, p_payment: l.payment, p_monthly_rate: l.rate, p_lender: l.lender,
    p_kind: l.kind, p_account: l.accountId, p_principal: l.principal,
  });
  if (error) throw new Error(error.message);
}

export async function closeLoan(db: Db, loanId: string, on: ISODate, amount: number, accountId: string | null): Promise<void> {
  const { error } = await db.rpc('close_loan', { p_loan: loanId, p_on: on, p_amount: amount, p_account: accountId });
  if (error) throw new Error(error.message);
}

/** Krediyi ve planlı taksitlerini siler (yanlış girişi düzeltmek için) */
export async function deleteLoan(db: Db, loanId: string): Promise<void> {
  const { data, error } = await db.from('loans').select('recurring_item_id').eq('id', loanId);
  if (error) throw new Error(error.message);
  const itemId = (data as { recurring_item_id: string }[])[0]?.recurring_item_id;
  if (!itemId) return;
  const del = await db.from('recurring_items').delete().eq('id', itemId);
  if (del.error) throw new Error(del.error.message);
}

// ---------------------------------------------------------------- kişisel borç / alacak

export type DebtDirection = 'lent' | 'borrowed';
export const debtDirectionKey: Record<DebtDirection, MessageKey> = { lent: 'debts.direction.lent', borrowed: 'debts.direction.borrowed' };

export interface DebtRow {
  id: string;
  person: string;
  direction: DebtDirection;
  amount: number;
  paid: number;
  remaining: number;
  issued_on: ISODate;
  issued_time?: string | null;
  due_date: ISODate | null;
  account_id: string | null;
  account_name: string | null;
  note: string | null;
  last_paid_on: ISODate | null;
  currency: string;
  /** kalanın TL karşılığı (kur yoksa null) */
  remaining_base: number | null;
}

export async function fetchDebts(db: Db, budgetId: string): Promise<DebtRow[]> {
  const { data, error } = await db.rpc('debt_overview', { p_budget: budgetId });
  if (error) throw new Error(error.message);
  return attachTimes(db, 'personal_debts', 'issued_time', (data as DebtRow[]).map((d) => ({
    ...d, amount: n(d.amount), paid: n(d.paid), remaining: n(d.remaining),
    remaining_base: d.remaining_base == null ? null : Number(d.remaining_base),
  })));
}

/** Kişi bazında açık alacak ve borç toplamları (TL karşılığıyla) */
export function debtTotals(rows: DebtRow[]) {
  const tl = (d: DebtRow) => d.remaining_base ?? d.remaining;
  return rows.reduce(
    (t, d) => (d.direction === 'lent' ? { ...t, receivable: t.receivable + tl(d) } : { ...t, payable: t.payable + tl(d) }),
    { receivable: 0, payable: 0 },
  );
}

export interface DebtForm {
  direction: DebtDirection;
  person: string;
  amount: string;
  issuedOn: string;
  issuedTime: string; // SS:DD, boş olabilir
  dueDate: string; // boş olabilir
  accountId: string | null;
  note: string;
  currency: string;
}
export const emptyDebtForm = (today: ISODate, direction: DebtDirection = 'lent', time = ''): DebtForm => ({
  direction, person: '', amount: '', issuedOn: formatDateTR(today), issuedTime: time, dueDate: '', accountId: null, note: '', currency: BASE_CURRENCY,
});
export const debtFormFrom = (d: DebtRow): DebtForm => ({
  direction: d.direction, person: d.person, amount: txt(d.amount), issuedOn: formatDateTR(d.issued_on), issuedTime: d.issued_time?.slice(0, 5) ?? '',
  dueDate: d.due_date ? formatDateTR(d.due_date) : '', accountId: d.account_id, note: d.note ?? '', currency: d.currency,
});

export interface DebtInput {
  direction: DebtDirection;
  person: string;
  amount: number;
  issuedOn: ISODate;
  /** SS:DD ya da null (düzenlemede kayıtlı saat korunur) */
  time: string | null;
  dueDate: ISODate | null;
  accountId: string | null;
  note: string | null;
  currency: string;
}

export function validateDebt(f: DebtForm): Result<DebtInput, keyof DebtForm> {
  const errors: FieldErrors<keyof DebtForm> = {};
  const person = f.person.trim();
  if (!person) errors.person = msg('validation.debtPerson');
  const amount = parseAmount(f.amount);
  if (amount == null || amount <= 0) errors.amount = msg('validation.amount');
  const issuedOn = parseDateTR(f.issuedOn);
  if (!issuedOn) errors.issuedOn = msg('validation.date');
  const t = optionalTime(f.issuedTime);
  if (t.error) errors.issuedTime = t.error;
  let dueDate: ISODate | null = null;
  if (f.dueDate.trim()) {
    dueDate = parseDateTR(f.dueDate);
    if (!dueDate) errors.dueDate = msg('validation.debtDueDate');
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { direction: f.direction, person, amount: amount!, issuedOn: issuedOn!, time: t.time, dueDate, accountId: f.accountId, note: f.note.trim() || null, currency: f.currency || BASE_CURRENCY } };
}

export async function addDebt(db: Db, budgetId: string, d: DebtInput): Promise<string> {
  const { data, error } = await withEntryTime(db.rpc('add_debt', {
    p_budget: budgetId, p_person: d.person, p_direction: d.direction, p_amount: d.amount,
    p_issued_on: d.issuedOn, p_due_date: d.dueDate, p_account: d.accountId, p_note: d.note, p_currency: d.currency,
  }), d.time);
  if (error) throw new Error(error.message);
  return data as string;
}

export async function updateDebt(db: Db, debtId: string, d: DebtInput): Promise<void> {
  const { error } = await withEntryTime(db.rpc('update_debt', {
    p_debt: debtId, p_person: d.person, p_amount: d.amount, p_issued_on: d.issuedOn, p_due_date: d.dueDate,
    p_account: d.accountId, p_note: d.note, p_currency: d.currency,
  }), d.time);
  if (error) throw new Error(error.message);
}

export async function addDebtPayment(db: Db, debtId: string, amount: number, paidOn: ISODate, accountId: string | null, time?: string | null): Promise<void> {
  const { error } = await withEntryTime(db.rpc('add_debt_payment', { p_debt: debtId, p_amount: amount, p_paid_on: paidOn, p_account: accountId }), time);
  if (error) throw new Error(error.message);
}

export async function deleteDebt(db: Db, debtId: string): Promise<void> {
  const { error } = await db.from('personal_debts').delete().eq('id', debtId);
  if (error) throw new Error(error.message);
}
