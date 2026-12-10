/**
 * Krediler ve kişisel borç / alacak: hesaplama, doğrulama ve API.
 */
import { clampDay, type ISODate } from './dates.ts';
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

// ---------------------------------------------------------------- ödeme planı

/** annuity: eşit taksitli · equal_principal: eşit anaparalı (azalan) · step: belli aralıkla artan/azalan · custom: elle düzenlenmiş */
export type LoanPlan = 'annuity' | 'equal_principal' | 'step' | 'custom';
export const loanPlanKey: Record<Exclude<LoanPlan, 'custom'>, MessageKey> = {
  annuity: 'loans.plan.annuity', equal_principal: 'loans.plan.equalPrincipal', step: 'loans.plan.step',
};

export interface ScheduleRow {
  seq: number;
  amount: number;
  principal: number;
  interest: number;
  /** taksitten sonra kalan anapara */
  balance: number;
}

/** Taksitleri faiz ve anapara olarak böler (kalan × aylık faiz = faiz). Faiz taksitten büyükse kalan artar. */
export function amortize(principal: number, r: number, amounts: number[]): ScheduleRow[] {
  let bal = principal;
  return amounts.map((amount, i) => {
    const interest = round2(bal * r);
    const p = round2(amount - interest);
    bal = round2(bal - p);
    return { seq: i + 1, amount: round2(amount), principal: p, interest, balance: Math.abs(bal) < 0.005 ? 0 : bal };
  });
}

/** Taksit listesinin aylık faizi: bugünkü değeri anaparaya eşitleyen oran (bisection). Toplam ≤ anapara ise 0. */
export function scheduleRate(principal: number, amounts: number[]): number {
  const total = amounts.reduce((a, b) => a + b, 0);
  if (total <= principal + 0.005 || principal <= 0) return 0;
  const pv = (r: number) => amounts.reduce((s, a, i) => s + a / Math.pow(1 + r, i + 1), 0);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > principal) lo = mid;
    else hi = mid;
  }
  return Math.round(((lo + hi) / 2) * 1e6) / 1e6;
}

/** Son taksiti kalan kuruşları kapatacak şekilde düzeltir */
function closeLast(principal: number, r: number, amounts: number[]): ScheduleRow[] {
  const rows = amortize(principal, r, amounts);
  const last = rows[rows.length - 1];
  if (last && last.balance !== 0) {
    amounts[amounts.length - 1] = round2(last.amount + last.balance);
    return amortize(principal, r, amounts);
  }
  return rows;
}

export interface PlanParams {
  principal: number;
  /** aylık faiz (vergiler dahil) */
  rate: number;
  term: number;
  plan: Exclude<LoanPlan, 'custom'>;
  /** eşit taksitlide bankanın taksiti (verilirse oran yerine bu kullanılır) */
  payment?: number | null;
  /** step: her değişimde taksit (1 + stepRate) ile çarpılır; azalan için eksi */
  stepRate?: number | null;
  /** step: kaç ayda bir değişir */
  stepEvery?: number | null;
}

/** Plan türüne göre taksit tablosu */
export function buildSchedule(p: PlanParams): ScheduleRow[] {
  const { principal: P, rate: r, term: n } = p;
  if (!(P > 0) || !(n >= 1)) return [];
  if (p.plan === 'equal_principal') {
    const part = round2(P / n);
    let bal = P;
    const amounts: number[] = [];
    for (let i = 0; i < n; i++) {
      const pr = i === n - 1 ? round2(bal) : part;
      amounts.push(round2(pr + bal * r));
      bal = round2(bal - pr);
    }
    return closeLast(P, r, amounts);
  }
  if (p.plan === 'step') {
    const g = 1 + (p.stepRate ?? 0);
    const k = Math.max(1, p.stepEvery ?? 12);
    const factor = (i: number) => Math.pow(g, Math.floor(i / k));
    // ilk taksit: bugünkü değerler toplamı anaparaya eşit olacak şekilde
    let pv = 0;
    for (let i = 0; i < n; i++) pv += factor(i) / Math.pow(1 + r, i + 1);
    const base = P / pv;
    return closeLast(P, r, Array.from({ length: n }, (_, i) => round2(base * factor(i))));
  }
  const pay = p.payment && p.payment > 0 ? p.payment : loanPayment(P, r, n);
  return closeLast(P, r, Array.from({ length: n }, () => pay));
}

/** Taksitlerin vade tarihleri (iş gününe kaydırılmamış): ilk taksitten itibaren her ay aynı gün */
export function scheduleDates(firstDue: ISODate, term: number): ISODate[] {
  const y = Number(firstDue.slice(0, 4));
  const m = Number(firstDue.slice(5, 7));
  const d = Number(firstDue.slice(8, 10));
  return Array.from({ length: term }, (_, i) => {
    const k = y * 12 + (m - 1) + i;
    return clampDay(Math.floor(k / 12), (k % 12) + 1, d);
  });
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
  plan_type?: LoanPlan;
  step_rate?: number | null;
  step_every?: number | null;
  /** eşit taksitli dışındaki planlarda taksit tablosu; yoksa null */
  schedule?: ScheduleRow[] | null;
}

/** Ekran için türetilmiş değerler: kalan taksit, kalan anapara, toplam faiz, sıradaki taksit */
export function loanSummary(l: LoanRow) {
  const paid = Math.min(l.paid_count, l.term_count);
  const remainingCount = l.closed_on ? 0 : l.term_count - paid;
  const sch = l.schedule?.length === l.term_count ? l.schedule : null;
  if (sch) {
    const amounts = sch.map((x) => x.amount);
    const total = amounts.reduce((a, b) => a + b, 0);
    const rest = sch.slice(paid);
    return {
      rate: l.monthly_rate ?? scheduleRate(l.principal, amounts),
      rateIsImplied: l.monthly_rate == null,
      remainingCount,
      remainingPrincipal: l.closed_on ? 0 : paid ? Math.max(0, sch[paid - 1].balance) : l.principal,
      remainingPayments: l.closed_on ? 0 : round2(rest.reduce((a, x) => a + x.amount, 0)),
      totalInterest: round2(total - l.principal),
      progress: l.term_count ? paid / l.term_count : 0,
      nextPayment: rest[0]?.amount ?? null,
      firstPayment: amounts[0],
      lastPayment: amounts[amounts.length - 1],
    };
  }
  const rate = l.monthly_rate ?? impliedMonthlyRate(l.principal, l.payment, l.term_count);
  return {
    rate,
    rateIsImplied: l.monthly_rate == null,
    remainingCount,
    remainingPrincipal: l.closed_on ? 0 : remainingPrincipal(l.principal, rate, l.payment, paid),
    remainingPayments: round2(remainingCount * l.payment),
    totalInterest: round2(l.payment * l.term_count - l.principal),
    progress: l.term_count ? paid / l.term_count : 0,
    nextPayment: remainingCount ? l.payment : null,
    firstPayment: l.payment,
    lastPayment: l.payment,
  };
}

export async function fetchLoans(db: Db, budgetId: string, today: ISODate): Promise<LoanRow[]> {
  const { data, error } = await db.rpc('loan_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  const loans = (data as LoanRow[]).map((l) => ({
    ...l, principal: n(l.principal), payment: n(l.payment), monthly_rate: l.monthly_rate == null ? null : Number(l.monthly_rate),
    fx_rate: l.fx_rate == null ? null : Number(l.fx_rate), plan_type: l.plan_type ?? 'annuity',
    step_rate: l.step_rate == null ? null : Number(l.step_rate), step_every: l.step_every ?? null, schedule: null as ScheduleRow[] | null,
  }));
  const planned = loans.filter((l) => l.plan_type !== 'annuity');
  if (planned.length) {
    const res = await db.from('loan_schedule').select('loan_id, seq, amount, principal_part, interest_part')
      .in('loan_id', planned.map((l) => l.id)).order('seq');
    if (!res.error) {
      const rows = res.data as { loan_id: string; seq: number; amount: number; principal_part: number; interest_part: number }[];
      for (const l of planned) {
        let bal = l.principal;
        l.schedule = rows.filter((x) => x.loan_id === l.id).map((x) => {
          const principal = n(x.principal_part);
          bal = round2(bal - principal);
          return { seq: x.seq, amount: n(x.amount), principal, interest: n(x.interest_part), balance: Math.abs(bal) < 0.005 ? 0 : bal };
        });
      }
    }
  }
  return loans;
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
  plan?: Exclude<LoanPlan, 'custom'>;
  /** step: değişim, %; artan için 5, azalan için -5 */
  stepRate?: string;
  /** step: kaç ayda bir */
  stepEvery?: string;
  /** elle düzeltilmiş taksitler (vade kadar); null: plandan hesaplanır */
  customAmounts?: string[] | null;
}
export const emptyLoanForm = (today: ISODate): LoanForm => ({
  kind: 'consumer', name: '', lender: '', principal: '', payment: '', rate: '', term: '', firstDue: formatDateTR(today), accountId: null,
  currency: BASE_CURRENCY, plan: 'annuity', stepRate: '', stepEvery: '12', customAmounts: null,
});
const txt = (v: number | null) => (v == null ? '' : inputNumber(v));
export const loanFormFrom = (l: LoanRow): LoanForm => ({
  kind: l.kind, name: l.name, lender: l.lender ?? '', principal: txt(l.principal), payment: txt(l.payment),
  rate: l.monthly_rate == null ? '' : txt(Math.round(l.monthly_rate * 1e6) / 1e4), term: String(l.term_count),
  firstDue: formatDateTR(l.first_due), accountId: l.account_id, currency: l.currency,
  plan: l.plan_type === 'equal_principal' || l.plan_type === 'step' ? l.plan_type : 'annuity',
  stepRate: l.step_rate == null ? '' : txt(Math.round(l.step_rate * 1e6) / 1e4),
  stepEvery: l.step_every == null ? '12' : String(l.step_every),
  customAmounts: l.plan_type === 'custom' && l.schedule?.length ? l.schedule.map((x) => inputNumber(x.amount)) : null,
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
  plan: LoanPlan;
  stepRate: number | null;
  stepEvery: number | null;
  /** eşit taksitli (elle düzeltilmemiş) dışında taksit tablosu */
  schedule: ScheduleRow[] | null;
}

/** Taksit tablosunu düzenlenebilir alan metinlerine çevirir */
export const scheduleInputs = (rows: ScheduleRow[]): string[] => rows.map((x) => inputNumber(x.amount));

/** Formdaki plan: elle düzeltilmiş taksitler ya da plan türüne göre hesaplanan tablo; hesaplanamıyorsa null */
export function formSchedule(f: LoanForm): { rows: ScheduleRow[]; rate: number; custom: boolean } | null {
  const P = parseAmount(f.principal);
  const N = Number(f.term.trim());
  if (!P || !(N >= 1 && N <= 480)) return null;
  const R = parsePercent(f.rate);
  const A = f.payment.trim() ? parseAmount(f.payment) : null;
  const plan = f.plan ?? 'annuity';
  if (f.customAmounts && f.customAmounts.length === N) {
    const amounts = f.customAmounts.map((v) => parseAmount(v) ?? (v.trim() === '0' ? 0 : NaN));
    if (amounts.some((a) => Number.isNaN(a))) return null;
    const rate = R != null && !Number.isNaN(R) ? R : scheduleRate(P, amounts);
    return { rows: amortize(P, rate, amounts), rate, custom: true };
  }
  let rate: number;
  if (R != null && !Number.isNaN(R)) rate = R;
  else if (plan === 'annuity' && A) rate = impliedMonthlyRate(P, A, N);
  else return null;
  const stepRate = parsePercent(f.stepRate ?? '');
  const stepEvery = Number((f.stepEvery ?? '').trim());
  if (plan === 'step' && (stepRate == null || Number.isNaN(stepRate) || !(stepEvery >= 1 && stepEvery <= 120))) return null;
  return {
    rows: buildSchedule({ principal: P, rate, term: N, plan, payment: plan === 'annuity' ? A : null, stepRate, stepEvery }),
    rate,
    custom: false,
  };
}

/** Eşit taksitlide taksit ya da faizden biri yeter; diğer planlarda faiz gerekir. Elle düzeltilmiş tabloda taksitler esas alınır. */
/** defaultName: ad boşsa kullanılan, ör. t('loans.defaultName', { kind }) */
export function validateLoan(f: LoanForm, defaultName = 'Loan'): Result<LoanInput, keyof LoanForm> {
  const errors: FieldErrors<keyof LoanForm> = {};
  const name = f.name.trim() || defaultName;
  const plan = f.plan ?? 'annuity';
  const custom = !!f.customAmounts;
  const principal = parseAmount(f.principal);
  if (principal == null || principal <= 0) errors.principal = msg('validation.loanPrincipal');
  const term = Number(f.term.trim());
  if (!/^\d{1,3}$/.test(f.term.trim()) || term < 1 || term > 480) errors.term = msg('validation.loanTerm');
  const rate = parsePercent(f.rate);
  if (Number.isNaN(rate)) errors.rate = msg('validation.monthlyRate');
  let payment: number | null = null;
  if (plan === 'annuity' && !custom) {
    if (f.payment.trim()) {
      payment = parseAmount(f.payment);
      if (payment == null || payment <= 0) errors.payment = msg('validation.loanPayment');
    } else if (rate == null) {
      errors.payment = msg('validation.loanPaymentOrRate');
    }
  } else if (!custom && rate == null) {
    errors.rate = msg('validation.loanRateRequired');
  }
  let stepRate: number | null = null;
  let stepEvery: number | null = null;
  if (plan === 'step' && !custom) {
    const sr = parsePercent(f.stepRate ?? '');
    if (sr == null || Number.isNaN(sr) || sr === 0 || sr <= -0.9) errors.stepRate = msg('validation.stepRate');
    else stepRate = sr;
    const se = Number((f.stepEvery ?? '').trim());
    if (!/^\d{1,3}$/.test((f.stepEvery ?? '').trim()) || se < 1 || se > 120) errors.stepEvery = msg('validation.stepEvery');
    else stepEvery = se;
  }
  if (custom && (f.customAmounts!.length !== term || f.customAmounts!.some((v) => parseAmount(v) == null && v.trim() !== '0'))) {
    errors.customAmounts = msg('validation.scheduleAmounts');
  }
  const firstDue = parseDateTR(f.firstDue);
  if (!firstDue) errors.firstDue = msg('validation.loanFirstDue');
  if (Object.keys(errors).length) return { ok: false, errors };
  const r = rate == null || Number.isNaN(rate) ? null : rate;
  const sch = plan === 'annuity' && !custom ? null : formSchedule(f);
  if (sch === null && (plan !== 'annuity' || custom)) return { ok: false, errors: { customAmounts: msg('validation.scheduleAmounts') } };
  return {
    ok: true,
    value: {
      kind: f.kind, name, lender: f.lender.trim() || null, principal: principal!, term,
      payment: sch ? sch.rows[0].amount : payment ?? loanPayment(principal!, r ?? 0, term), rate: r, firstDue: firstDue!, accountId: f.accountId,
      currency: f.currency || BASE_CURRENCY,
      plan: custom ? 'custom' : plan, stepRate, stepEvery, schedule: sch ? sch.rows : null,
    },
  };
}

/** Planı kaydeder; eşit taksitli (elle düzeltilmemiş) kredide plan silinir, taksit sabit kalır */
export async function saveLoanSchedule(db: Db, loanId: string, l: LoanInput): Promise<void> {
  const { error } = await db.rpc('set_loan_schedule', {
    p_loan: loanId, p_plan: l.schedule ? l.plan : 'annuity', p_step_rate: l.stepRate, p_step_every: l.stepEvery,
    p_rows: l.schedule ? l.schedule.map((x) => ({ seq: x.seq, amount: x.amount, principal: x.principal, interest: x.interest })) : null,
  });
  if (error) throw new Error(error.message);
}

export async function addLoan(db: Db, budgetId: string, l: LoanInput): Promise<string> {
  const { data, error } = await db.rpc('add_loan', {
    p_budget: budgetId, p_name: l.name, p_principal: l.principal, p_payment: l.payment, p_term: l.term,
    p_first_due: l.firstDue, p_monthly_rate: l.rate, p_lender: l.lender, p_kind: l.kind, p_account: l.accountId,
    p_currency: l.currency,
  });
  if (error) throw new Error(error.message);
  if (l.schedule) await saveLoanSchedule(db, data as string, l);
  return data as string;
}

/** wasPlanned: kredinin kayıtlı bir planı var mı (yoksa ve yeni plan da yoksa plan çağrısı atlanır) */
export async function updateLoan(db: Db, loanId: string, l: LoanInput, wasPlanned = true): Promise<void> {
  const { error } = await db.rpc('update_loan', {
    p_loan: loanId, p_name: l.name, p_payment: l.payment, p_monthly_rate: l.rate, p_lender: l.lender,
    p_kind: l.kind, p_account: l.accountId, p_principal: l.principal,
  });
  if (error) throw new Error(error.message);
  if (l.schedule || wasPlanned) await saveLoanSchedule(db, loanId, l);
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
