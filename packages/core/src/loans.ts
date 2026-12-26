/**
 * Krediler ve kişisel borç / alacak: hesaplama, doğrulama ve API.
 */
import { clampDay, type ISODate } from './dates.ts';
import { formatDateTR, optionalTime, parseAmount, parseDateTR, parsePercent, withEntryTime, type FieldErrors } from './entries.ts';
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
  return Math.round(((lo + hi) / 2) * 1e12) / 1e12;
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
export const loanPlanKey: Record<LoanPlan, MessageKey> = {
  annuity: 'loans.plan.annuity', equal_principal: 'loans.plan.equalPrincipal', step: 'loans.plan.step', custom: 'loans.plan.custom',
};
export const loanPlanHintKey: Record<LoanPlan, MessageKey> = {
  annuity: 'loans.planHint.annuity', equal_principal: 'loans.planHint.equalPrincipal', step: 'loans.planHint.step', custom: 'loans.planHint.custom',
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
export function scheduleRate(principal: number, amounts: number[], offset = 0): number {
  const total = amounts.reduce((a, b) => a + b, 0);
  if (total <= principal + 0.005 || principal <= 0) return 0;
  const pv = (r: number) => amounts.reduce((s, a, i) => s + a / Math.pow(1 + r, i + 1 + offset), 0);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > principal) lo = mid;
    else hi = mid;
  }
  return Math.round(((lo + hi) / 2) * 1e12) / 1e12;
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
  /** ödemesiz dönem (ay) */
  graceMonths?: number | null;
  /** interest_only: ilk taksitlerde yalnız faiz (vadeye dahil) · capitalized: ilk taksitten önceki aylar, faiz anaparaya eklenir */
  graceKind?: GraceKind | null;
  /** son taksitte ayrıca ödenen toplu tutar */
  balloon?: number | null;
}

export type GraceKind = 'interest_only' | 'capitalized';

/** Ödemesiz dönem faizi anaparaya ekleniyorsa taksitlerin başladığı anapara */
export const graceStart = (principal: number, r: number, g: number | null | undefined, kind: GraceKind | null | undefined) =>
  g && g > 0 && kind === 'capitalized' ? round2(principal * Math.pow(1 + r, g)) : principal;

/** Plan türüne göre taksit tablosu (ödemesiz dönem ve balon ödeme dahil) */
export function buildSchedule(p: PlanParams): ScheduleRow[] {
  const { rate: r, term } = p;
  if (!(p.principal > 0) || !(term >= 1)) return [];
  const g = Math.max(0, Math.floor(p.graceMonths ?? 0));
  const kind = p.graceKind ?? 'interest_only';
  const P = graceStart(p.principal, r, g, kind);
  const lead = g > 0 && kind === 'interest_only' ? Math.min(g, term - 1) : 0;
  const n = term - lead;
  const B = Math.min(Math.max(0, p.balloon ?? 0), P);
  const v = Math.pow(1 + r, -n); // balonun bugünkü değeri için
  let main: number[];
  if (p.plan === 'equal_principal') {
    const part = round2((P - B) / n);
    let bal = P;
    main = [];
    for (let i = 0; i < n; i++) {
      const pr = i === n - 1 ? round2(bal - B) : part;
      main.push(round2(pr + bal * r));
      bal = round2(bal - pr);
    }
  } else if (p.plan === 'step') {
    const gr = 1 + (p.stepRate ?? 0);
    const k = Math.max(1, p.stepEvery ?? 12);
    const factor = (i: number) => Math.pow(gr, Math.floor(i / k));
    // ilk taksit: bugünkü değerler toplamı (balon hariç) anaparaya eşit olacak şekilde
    let pv = 0;
    for (let i = 0; i < n; i++) pv += factor(i) / Math.pow(1 + r, i + 1);
    const base = (P - B * v) / pv;
    main = Array.from({ length: n }, (_, i) => round2(base * factor(i)));
  } else {
    const plain = !g && !B && p.payment && p.payment > 0;
    const pay = plain ? p.payment! : loanPayment(P - B * v, r, n);
    main = Array.from({ length: n }, () => pay);
  }
  if (B) main[n - 1] = round2(main[n - 1] + B);
  return closeLast(P, r, [...Array.from({ length: lead }, () => round2(P * r)), ...main]);
}

// ---------------------------------------------------------------- banka planını yapıştırma

const DATE_RE = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/;
// kuruşlu tutarlar: 10.112,52 · 10,112.52 · 10112,52 · 0,00
const MONEY_RE = /(?<![\d.,])\d{1,3}(?:[.,\s]\d{3})*[.,]\d{2}(?![\d.,]*\d)|(?<![\d.,])\d+[.,]\d{2}(?![\d.,]*\d)/g;

function moneyValue(tok: string): number {
  const dec = tok.slice(-2);
  const int = tok.slice(0, -3).replace(/[.,\s]/g, '');
  return Number(`${int}.${dec}`);
}

/**
 * İnternet şubesinden ya da PDF'ten kopyalanan ödeme planından taksit tutarlarını çıkarır.
 * Her satırdaki kuruşlu tutarlardan taksit, kalan hariç diğerlerinin (anapara, faiz, vergiler) toplamına eşit olandır;
 * böyle bir tutar yoksa satırdaki ilk tutar alınır. Tarihli satır varsa yalnız onlar okunur.
 */
export function parseBankSchedule(text: string): { amounts: number[]; firstDue: ISODate | null } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const dated = lines.filter((l) => DATE_RE.test(l));
  const use = dated.length >= 2 ? dated : lines;
  let firstDue: ISODate | null = null;
  const amounts: number[] = [];
  for (const line of use) {
    const dm = line.match(DATE_RE);
    const rest = dm ? line.replace(dm[0], ' ') : line;
    const vals = (rest.match(MONEY_RE) ?? []).map(moneyValue).filter((x) => Number.isFinite(x));
    if (!vals.length) continue;
    if (dm && !firstDue) {
      const [, d, m, y] = dm;
      firstDue = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}` as ISODate;
    }
    let pick = vals[0];
    if (vals.length >= 3) {
      const body = vals.slice(0, -1); // son sütun genelde kalan borç
      for (let i = 0; i < body.length; i++) {
        const others = body.reduce((a, x, j) => (j === i ? a : a + x), 0);
        if (Math.abs(body[i] - others) < 0.05 * Math.max(1, body.length - 1)) {
          pick = body[i];
          break;
        }
      }
    }
    amounts.push(round2(pick));
  }
  return { amounts, firstDue };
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
  grace_months?: number | null;
  grace_kind?: GraceKind | null;
  balloon?: number | null;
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
      remainingPrincipal: l.closed_on ? 0 : paid ? Math.max(0, sch[paid - 1].balance) : round2(sch[0].balance + sch[0].principal),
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
    step_rate: l.step_rate == null ? null : Number(l.step_rate), step_every: l.step_every ?? null,
    grace_months: l.grace_months ?? null, grace_kind: l.grace_kind ?? null, balloon: l.balloon == null ? null : Number(l.balloon),
    schedule: null as ScheduleRow[] | null,
  }));
  const planned = loans.filter((l) => l.plan_type !== 'annuity' || l.grace_months || l.balloon);
  if (planned.length) {
    const res = await db.from('loan_schedule').select('loan_id, seq, amount, principal_part, interest_part')
      .in('loan_id', planned.map((l) => l.id)).order('seq');
    if (!res.error) {
      const rows = res.data as { loan_id: string; seq: number; amount: number; principal_part: number; interest_part: number }[];
      for (const l of planned) {
        const own = rows.filter((x) => x.loan_id === l.id);
        // faizi anaparaya eklenen ödemesiz dönemde taksitler daha büyük bir anaparadan başlar
        let bal = Math.max(l.principal, round2(own.reduce((a, x) => a + n(x.principal_part), 0)));
        l.schedule = own.map((x) => {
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
  /** custom: taksitler tabloya tek tek girilir */
  plan?: LoanPlan;
  /** step: değişim, %; artan için 5, azalan için -5 */
  stepRate?: string;
  /** step: kaç ayda bir */
  stepEvery?: string;
  /** elle düzeltilmiş taksitler (vade kadar); null: plandan hesaplanır */
  customAmounts?: string[] | null;
  /** ödemesiz dönem (ay); boş: yok */
  graceMonths?: string;
  graceKind?: GraceKind;
  /** son taksitteki balon ödeme; boş: yok */
  balloon?: string;
}
export const emptyLoanForm = (today: ISODate): LoanForm => ({
  kind: 'consumer', name: '', lender: '', principal: '', payment: '', rate: '', term: '', firstDue: formatDateTR(today), accountId: null,
  currency: BASE_CURRENCY, plan: 'annuity', stepRate: '', stepEvery: '12', customAmounts: null, graceMonths: '', graceKind: 'interest_only', balloon: '',
});
const txt = (v: number | null) => (v == null ? '' : inputNumber(v));
export const loanFormFrom = (l: LoanRow): LoanForm => ({
  kind: l.kind, name: l.name, lender: l.lender ?? '', principal: txt(l.principal), payment: txt(l.payment),
  rate: l.monthly_rate == null ? '' : txt(Math.round(l.monthly_rate * 1e6) / 1e4), term: String(l.term_count),
  firstDue: formatDateTR(l.first_due), accountId: l.account_id, currency: l.currency,
  plan: l.plan_type ?? 'annuity',
  stepRate: l.step_rate == null ? '' : txt(Math.round(l.step_rate * 1e6) / 1e4),
  stepEvery: l.step_every == null ? '12' : String(l.step_every),
  customAmounts: l.plan_type === 'custom' && l.schedule?.length ? l.schedule.map((x) => inputNumber(x.amount)) : null,
  graceMonths: l.grace_months ? String(l.grace_months) : '',
  graceKind: l.grace_kind ?? 'interest_only',
  balloon: l.balloon ? inputNumber(l.balloon) : '',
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
  graceMonths: number | null;
  graceKind: GraceKind | null;
  balloon: number | null;
  /** eşit taksitli (elle düzeltilmemiş) dışında taksit tablosu */
  schedule: ScheduleRow[] | null;
}

/** Formdaki ödemesiz dönem ve balon; boşsa null, geçersizse NaN */
export function formExtras(f: LoanForm): { grace: number | null; kind: GraceKind; balloon: number | null } {
  // tabloya girilen planda ödemesiz aylar ve balon doğrudan satırlara yazılır
  if (f.plan === 'custom') return { grace: null, kind: 'interest_only', balloon: null };
  const g = (f.graceMonths ?? '').trim();
  const b = (f.balloon ?? '').trim();
  const grace = !g || g === '0' ? null : /^\d{1,2}$/.test(g) ? Number(g) : NaN;
  const balloon = !b ? null : parseAmount(b) ?? NaN;
  return { grace, kind: f.graceKind ?? 'interest_only', balloon };
}

/** Taksit tablosunu düzenlenebilir alan metinlerine çevirir */
export const scheduleInputs = (rows: ScheduleRow[]): string[] => rows.map((x) => inputNumber(x.amount));
export const amountInputs = (amounts: number[]): string[] => amounts.map((a) => inputNumber(a));

/** Tabloya girilen taksitleri vadeye göre uzatır ya da kısaltır; girilmiş tutarlar korunur */
export function resizeAmounts(amounts: string[] | null | undefined, term: number): string[] {
  const n = term >= 1 && term <= 480 ? Math.floor(term) : 0;
  return Array.from({ length: n }, (_, i) => amounts?.[i] ?? '');
}

/** i. taksitin tutarını sonraki taksitlere de yazar */
export const fillDown = (amounts: string[], i: number): string[] => amounts.map((v, j) => (j > i ? amounts[i] : v));

/** Tabloda dolu (geçerli) taksit sayısı */
export const filledCount = (amounts: string[] | null | undefined): number =>
  (amounts ?? []).filter((v) => parseAmount(v) != null || v.trim() === '0').length;

/** Formdaki plan: elle düzeltilmiş taksitler ya da plan türüne göre hesaplanan tablo; hesaplanamıyorsa null */
export function formSchedule(f: LoanForm): { rows: ScheduleRow[]; rate: number; custom: boolean } | null {
  const P = parseAmount(f.principal);
  const N = Number(f.term.trim());
  if (!P || !(N >= 1 && N <= 480)) return null;
  const R = parsePercent(f.rate);
  const A = f.payment.trim() ? parseAmount(f.payment) : null;
  const plan = f.plan ?? 'annuity';
  const x = formExtras(f);
  if (Number.isNaN(x.grace) || Number.isNaN(x.balloon)) return null;
  const capG = x.grace && x.kind === 'capitalized' ? x.grace : 0;
  if (plan === 'custom' && f.customAmounts?.length !== N) return null;
  if (f.customAmounts && f.customAmounts.length === N) {
    const amounts = f.customAmounts.map((v) => parseAmount(v) ?? (v.trim() === '0' ? 0 : NaN));
    if (amounts.some((a) => Number.isNaN(a))) return null;
    const rate = R != null && !Number.isNaN(R) ? R : scheduleRate(P, amounts, capG);
    return { rows: amortize(graceStart(P, rate, capG, 'capitalized'), rate, amounts), rate, custom: true };
  }
  const extras = !!x.grace || !!x.balloon;
  let rate: number;
  if (R != null && !Number.isNaN(R)) rate = R;
  else if (plan === 'annuity' && A && !extras) rate = impliedMonthlyRate(P, A, N);
  else return null;
  const stepRate = parsePercent(f.stepRate ?? '');
  const stepEvery = Number((f.stepEvery ?? '').trim());
  if (plan === 'step' && (stepRate == null || Number.isNaN(stepRate) || !(stepEvery >= 1 && stepEvery <= 120))) return null;
  return {
    rows: buildSchedule({
      principal: P, rate, term: N, plan: plan === 'custom' ? 'annuity' : plan, payment: plan === 'annuity' && !extras ? A : null, stepRate, stepEvery,
      graceMonths: x.grace, graceKind: x.kind, balloon: x.balloon,
    }),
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
  const custom = plan === 'custom' || !!f.customAmounts;
  const principal = parseAmount(f.principal);
  if (principal == null || principal <= 0) errors.principal = msg('validation.loanPrincipal');
  const term = Number(f.term.trim());
  if (!/^\d{1,3}$/.test(f.term.trim()) || term < 1 || term > 480) errors.term = msg('validation.loanTerm');
  const rate = parsePercent(f.rate);
  if (Number.isNaN(rate)) errors.rate = msg('validation.monthlyRate');
  const x = formExtras(f);
  const extras = !!x.grace || !!x.balloon;
  if (Number.isNaN(x.grace) || (x.grace != null && (x.grace > 60 || (x.kind === 'interest_only' && x.grace >= term)))) {
    errors.graceMonths = msg('validation.grace');
  }
  if (Number.isNaN(x.balloon) || (x.balloon != null && (x.balloon <= 0 || (principal != null && x.balloon >= principal)))) {
    errors.balloon = msg('validation.balloon');
  }
  let payment: number | null = null;
  if (plan === 'annuity' && !custom && !extras) {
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
  if (custom && ((f.customAmounts?.length ?? 0) !== term || (f.customAmounts ?? []).some((v) => parseAmount(v) == null && v.trim() !== '0'))) {
    errors.customAmounts = msg('validation.scheduleAmounts');
  }
  const firstDue = parseDateTR(f.firstDue);
  if (!firstDue) errors.firstDue = msg('validation.loanFirstDue');
  if (Object.keys(errors).length) return { ok: false, errors };
  const r = rate == null || Number.isNaN(rate) ? null : rate;
  const needsPlan = plan !== 'annuity' || custom || extras;
  const sch = needsPlan ? formSchedule(f) : null;
  if (sch === null && needsPlan) return { ok: false, errors: { customAmounts: msg('validation.scheduleAmounts') } };
  return {
    ok: true,
    value: {
      kind: f.kind, name, lender: f.lender.trim() || null, principal: principal!, term,
      payment: sch ? sch.rows[0].amount : payment ?? loanPayment(principal!, r ?? 0, term), rate: r, firstDue: firstDue!, accountId: f.accountId,
      currency: f.currency || BASE_CURRENCY,
      plan: custom ? 'custom' : plan, stepRate, stepEvery, schedule: sch ? sch.rows : null,
      graceMonths: x.grace, graceKind: x.grace ? x.kind : null, balloon: x.balloon,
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
  if (l.schedule && (l.graceMonths || l.balloon || l.plan !== 'annuity')) {
    const res = await db.rpc('set_loan_plan_extras', { p_loan: loanId, p_grace_months: l.graceMonths, p_grace_kind: l.graceKind, p_balloon: l.balloon });
    if (res.error) throw new Error(res.error.message);
  }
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
  /** toplamlara, net varlığa ve nakit akışına girmez */
  exclude_from_stats?: boolean;
}

/** Arşivdekiler gelmez */
export async function fetchDebts(db: Db, budgetId: string): Promise<DebtRow[]> {
  type Extra = { id: string; issued_time: string | null; exclude_from_stats: boolean };
  const [{ data, error }, extras] = await Promise.all([
    db.rpc('debt_overview', { p_budget: budgetId }),
    db.from('personal_debts').select('id, issued_time, exclude_from_stats').eq('budget_id', budgetId).then(
      (r: { data: Extra[] | null; error: unknown }) => (r.error ? [] : r.data ?? []),
      () => [],
    ),
  ]);
  if (error) throw new Error(error.message);
  const byId = new Map((extras as Extra[]).map((x) => [x.id, x]));
  return (data as DebtRow[]).map((d) => ({
    ...d, amount: n(d.amount), paid: n(d.paid), remaining: n(d.remaining),
    remaining_base: d.remaining_base == null ? null : Number(d.remaining_base),
    issued_time: byId.get(d.id)?.issued_time ?? null,
    exclude_from_stats: byId.get(d.id)?.exclude_from_stats ?? false,
  }));
}

export interface ArchivedDebt { id: string; person: string; direction: DebtDirection; amount: number; remaining: number; currency: string }

/** Arşivdeki borç ve alacaklar, kişi adına göre */
export async function fetchArchivedDebts(db: Db, budgetId: string): Promise<ArchivedDebt[]> {
  const { data, error } = await db.from('personal_debts').select('id, person, direction, amount, currency').eq('budget_id', budgetId)
    .eq('is_archived', true).order('person');
  if (error) throw new Error(error.message);
  const rows = data as Omit<ArchivedDebt, 'remaining'>[];
  if (!rows.length) return [];
  const left = await db.from('v_debt_balances').select('debt_id, remaining').eq('budget_id', budgetId);
  if (left.error) throw new Error(left.error.message);
  const byId = new Map((left.data as { debt_id: string; remaining: number }[]).map((x) => [x.debt_id, n(x.remaining)]));
  return rows.map((d) => ({ ...d, amount: n(d.amount), remaining: byId.get(d.id) ?? 0 }));
}

export async function setDebtExcluded(db: Db, debtId: string, excluded: boolean): Promise<void> {
  const { error } = await db.rpc('set_debt_excluded', { p_debt: debtId, p_excluded: excluded });
  if (error) throw new Error(error.message);
}

export async function setDebtArchived(db: Db, debtId: string, archived: boolean): Promise<void> {
  const { error } = await db.rpc('set_debt_archived', { p_debt: debtId, p_archived: archived });
  if (error) throw new Error(error.message);
}

/** Açık alacak ve borç toplamları (TL karşılığıyla); istatistik dışı kayıtlar girmez */
export function debtTotals(rows: DebtRow[]) {
  const tl = (d: DebtRow) => d.remaining_base ?? d.remaining;
  return rows.filter((d) => !d.exclude_from_stats).reduce(
    (t, d) => (d.direction === 'lent' ? { ...t, receivable: t.receivable + tl(d) } : { ...t, payable: t.payable + tl(d) }),
    { receivable: 0, payable: 0 },
  );
}

/** Kapanmamış borç ve alacaklar: vadesi yakın olan başta, vadesizler sonda büyükten küçüğe */
export function openDebts(rows: DebtRow[]): DebtRow[] {
  const size = (d: DebtRow) => d.remaining_base ?? d.remaining;
  return rows.filter((d) => d.remaining > 0).sort((a, b) =>
    a.due_date !== b.due_date ? (!a.due_date ? 1 : !b.due_date ? -1 : a.due_date < b.due_date ? -1 : 1) : size(b) - size(a));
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
