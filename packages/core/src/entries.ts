/**
 * Kart, gelir ve fatura girişi: form doğrulaması (web ve mobil aynı kuralları kullanır)
 * ve Supabase fonksiyon çağrıları.
 */
import { BASE_CURRENCY } from './format.ts';
import type { CardSummary } from './api.ts';
import type { ISODate } from './dates.ts';
import { dbErrorMessage } from './db-errors.ts';
import { getInputLocale, inputNumber, parseLocaleNumber } from './i18n/format.ts';
import { msg, type MessageKey, type Msg } from './i18n/translate.ts';
import { cardDebtChoice, type CardDebt } from './card-debt.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };

export type RecurringKind = 'income' | 'fixed_expense' | 'variable_expense';

export const recurringKindKey: Record<RecurringKind, MessageKey> = {
  income: 'recurring.kind.income',
  fixed_expense: 'recurring.kind.fixed_expense',
  variable_expense: 'recurring.kind.variable_expense',
};

/** Listelerde görünen tür: sabit giderlerden abonelik işaretliler "Abonelik" */
export const recurringTypeKey = (r: { kind: RecurringKind; is_subscription?: boolean }): MessageKey =>
  r.is_subscription ? 'recurring.subscription' : recurringKindKey[r.kind];

/** "12.500", "12500,75", "1,250.5", "1.250,5 ₺" → sayı; geçersizse null */
export function parseAmount(raw: string): number | null {
  // Hem "1.250,50" hem "1,250.50" kabul edilir; tek ayraçta giriş dilinin ondalık ayracı belirleyicidir
  return parseLocaleNumber(raw, getInputLocale(), 2);
}

/** Yüzde girişi: "40" → 0.4; boş → null; geçersiz → NaN */
export function parsePercent(raw: string): number | null {
  const s = raw.replace('%', '').trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  // 3,99 → 0.0399 (kayan nokta hatası olmadan, 6 ondalık)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 1e4) / 1e6 : NaN;
}

function parseDay(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d{1,2}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 31 ? n : null;
}

export type FieldErrors<K extends string> = Partial<Record<K, Msg>>;
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

// ---------------------------------------------------------------- kart

export interface CardForm {
  name: string;
  dueDay: string;
  statementDay: string;
  creditLimit: string;
  last4: string;
  /** Kart bazında asgari ödeme oranı, yüzde (boş: Ayarlar'daki oran) */
  minRate: string;
}
export const emptyCardForm: CardForm = { name: '', dueDay: '', statementDay: '', creditLimit: '', last4: '', minRate: '' };

export interface CardInput {
  name: string;
  dueDay: number;
  statementDay: number | null;
  creditLimit: number | null;
  last4: string | null;
  minPaymentRate: number | null;
}

export function validateCard(f: CardForm): Result<CardInput, keyof CardForm> {
  const errors: FieldErrors<keyof CardForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = msg('validation.cardName');
  const dueDay = parseDay(f.dueDay);
  if (dueDay == null) errors.dueDay = msg('validation.dueDay');
  let statementDay: number | null = null;
  if (f.statementDay.trim()) {
    statementDay = parseDay(f.statementDay);
    if (statementDay == null) errors.statementDay = msg('validation.statementDay');
  }
  let creditLimit: number | null = null;
  if (f.creditLimit.trim()) {
    creditLimit = parseAmount(f.creditLimit);
    if (creditLimit == null) errors.creditLimit = msg('validation.creditLimit');
  }
  const last4 = f.last4.trim() || null;
  if (last4 && !/^\d{4}$/.test(last4)) errors.last4 = msg('validation.last4');
  const minPaymentRate = parsePercent(f.minRate ?? '');
  if (Number.isNaN(minPaymentRate)) errors.minRate = msg('validation.minRate');
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, dueDay: dueDay!, statementDay, creditLimit, last4, minPaymentRate } };
}

export async function addCard(db: Db, budgetId: string, c: CardInput): Promise<string> {
  const { data, error } = await db.rpc('add_card', {
    p_budget: budgetId, p_name: c.name, p_due_day: c.dueDay, p_statement_day: c.statementDay,
    p_credit_limit: c.creditLimit, p_last4: c.last4, p_min_payment_rate: c.minPaymentRate,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

/** Kartı ve ona bağlı ekstre, taksit ve harcamaları siler */
export async function deleteCard(db: Db, cardId: string): Promise<void> {
  const { error } = await db.from('accounts').delete().eq('id', cardId);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- gelir / gider

export interface RecurringForm {
  kind: RecurringKind;
  name: string;
  amount: string;
  dayOfMonth: string;
  monthsCount: string;
  accountId: string | null; // null: banka / nakit
  /** kaç ayda bir: 1 aylık, 3, 6, 12 (yıllık) */
  interval: RecurringInterval;
  /** dönemsel kalemlerde ilk (ya da sıradaki) ödeme tarihi, GG.AA.YYYY; gün buradan alınır */
  firstDue: string;
  /** sabit tutarlı abonelik (Netflix, Spotify); yalnızca sabit giderde */
  isSubscription: boolean;
  /** kredi kartına bağlıysa karttan çekildiği gün (fatura kesimi); boşsa ödeme günü */
  chargeDay: string;
  /** tutarın para birimi; döviz yalnızca sabit gider ve abonelikte */
  currency: string;
}
export type RecurringInterval = 1 | 2 | 3 | 4 | 6 | 12;
export const recurringIntervals: RecurringInterval[] = [1, 3, 6, 12];
export const intervalKey: Record<RecurringInterval, MessageKey> = {
  1: 'recurring.interval.1', 2: 'recurring.interval.2', 3: 'recurring.interval.3', 4: 'recurring.interval.4', 6: 'recurring.interval.6', 12: 'recurring.interval.12',
};
/** Dönemsel bir tutarın aylık karşılığı (biriktirme için) */
export const monthlyEquivalent = (amount: number, interval: number) => Math.round((amount / Math.max(1, interval)) * 100) / 100;

export const emptyRecurringForm = (kind: RecurringKind, isSubscription = false): RecurringForm => ({
  kind, name: '', amount: '', dayOfMonth: '', monthsCount: '', accountId: null, interval: 1, firstDue: '',
  isSubscription: kind === 'fixed_expense' && isSubscription, chargeDay: '', currency: BASE_CURRENCY,
});

export interface RecurringInput {
  kind: RecurringKind;
  name: string;
  amount: number;
  dayOfMonth: number;
  monthsCount: number | null;
  accountId: string | null;
  intervalMonths: RecurringInterval;
  /** dönemsel kalemlerde ilk ödeme tarihi; aylıkta null (bugünden başlar) */
  startDate: ISODate | null;
  isSubscription: boolean;
  chargeDay: number | null;
  currency: string;
}

/** Döviz seçilebilen türler: sabit gider ve abonelik (fatura tahmini TL ortalamasıyla, gelir TL ile yürür) */
export const recurringAllowsCurrency = (kind: RecurringKind) => kind === 'fixed_expense';

export function validateRecurring(f: RecurringForm): Result<RecurringInput, keyof RecurringForm> {
  const errors: FieldErrors<keyof RecurringForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = f.kind === 'income' ? msg('validation.incomeName') : msg('validation.recurringName');
  const amount = parseAmount(f.amount);
  if (amount == null || amount <= 0) {
    errors.amount = f.kind === 'variable_expense' ? msg('validation.billAmount') : msg('validation.recurringAmount');
  }
  const periodic = f.interval > 1;
  let dayOfMonth: number | null = null;
  let startDate: ISODate | null = null;
  if (periodic) {
    startDate = parseDateTR(f.firstDue);
    if (!startDate) errors.firstDue = msg('validation.firstDue');
    else dayOfMonth = Number(startDate.slice(8, 10));
  } else {
    dayOfMonth = parseDay(f.dayOfMonth);
    if (dayOfMonth == null) errors.dayOfMonth = msg('validation.dayOfMonth');
  }
  let monthsCount: number | null = null;
  if (f.monthsCount.trim()) {
    const n = Number(f.monthsCount.trim());
    if (!Number.isInteger(n) || n < 1 || n > 600) {
      errors.monthsCount = periodic ? msg('validation.timesCount') : msg('validation.monthsCount');
    } else monthsCount = n;
  }
  let chargeDay: number | null = null;
  if (f.chargeDay.trim()) {
    chargeDay = parseDay(f.chargeDay);
    if (chargeDay == null) errors.chargeDay = msg('validation.chargeDay');
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind: f.kind, name, amount: amount!, dayOfMonth: dayOfMonth!, monthsCount, accountId: f.accountId, intervalMonths: f.interval, startDate,
      isSubscription: f.kind === 'fixed_expense' && f.isSubscription, chargeDay,
      currency: recurringAllowsCurrency(f.kind) ? f.currency || BASE_CURRENCY : BASE_CURRENCY,
    },
  };
}

export async function addRecurring(db: Db, budgetId: string, r: RecurringInput, startDate?: ISODate): Promise<string> {
  const { data, error } = await db.rpc('add_recurring', {
    p_budget: budgetId, p_kind: r.kind, p_name: r.name, p_amount: r.amount, p_day_of_month: r.dayOfMonth,
    p_months_count: r.monthsCount, p_account: r.accountId, p_interval_months: r.intervalMonths,
    p_is_subscription: r.isSubscription, p_charge_day: r.chargeDay, p_currency: r.currency,
    ...((r.startDate ?? startDate) ? { p_start_date: r.startDate ?? startDate } : {}),
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function deleteRecurring(db: Db, itemId: string): Promise<void> {
  const { error } = await db.from('recurring_items').delete().eq('id', itemId);
  if (error) throw new Error(error.message);
}

export interface RecurringRow {
  id: string;
  kind: RecurringKind;
  name: string;
  amount: number;
  day_of_month: number;
  account_id: string | null;
  account_name: string | null;
  months_count: number | null;
  start_date: ISODate;
  next_due: ISODate | null;
  next_amount: number | null;
  remaining: number;
  interval_months: RecurringInterval;
  is_subscription: boolean;
  /** karttan çekim günü (yalnızca kartta anlamlı) */
  charge_day: number | null;
  /** kredi kartına bağlı mı */
  on_card: boolean;
  /** amount bu para biriminde; next_amount her zaman bütçenin para biriminde */
  currency: string;
}

export async function fetchRecurring(db: Db, budgetId: string, today: ISODate): Promise<RecurringRow[]> {
  const { data, error } = await db.rpc('recurring_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as RecurringRow[]).map((r) => ({
    ...r, amount: Number(r.amount), next_amount: r.next_amount == null ? null : Number(r.next_amount),
    interval_months: (Number(r.interval_months) || 1) as RecurringInterval,
  }));
}

/** Supabase hata mesajını kullanıcıya gösterilecek mesaja çevirir (sunucunun kural mesajları dbErrorMessage ile) */
export function entryErrorMessage(e: unknown): Msg {
  const m = e instanceof Error ? e.message : String(e);
  if (/yetkin yok|row-level security/i.test(m)) return msg('errors.noPermission');
  if (/fetch|network/i.test(m)) return msg('errors.network');
  return dbErrorMessage(m) ?? msg('errors.saveFailed');
}

// ---------------------------------------------------------------- tarih girişi

/** "30.11.2026", "30/11/2026", "2026-11-30" → ISO; geçersizse null */
export function parseDateTR(raw: string): ISODate | null {
  const s = raw.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (r) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else {
    r = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
    if (!r) return null;
    [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` as ISODate;
}

/** ISO → "30.11.2026" (form alanında göstermek için) */
export const formatDateTR = (iso: ISODate) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

// ---------------------------------------------------------------- taksit

export interface InstallmentForm {
  cardId: string | null;
  description: string;
  amountMode: 'total' | 'monthly';
  amount: string;
  count: string;
  purchaseDate: string; // GG.AA.YYYY
  purchaseTime: string; // SS:DD, boş olabilir
  deferCycles: string;
  /** new: tarihiyle girilen alışveriş; ongoing: sıradaki taksit numarasıyla girilen eski plan */
  timing: 'new' | 'ongoing';
  /** ongoing: sıradaki (kesilmemiş) ekstreye düşen taksitin numarası */
  currentSeq: string;
  /** karta girilen toplam borcun içinde; null: kullanıcı seçmedi (cardDebtChoice karar verir) */
  inCardDebt: boolean | null;
}
export const emptyInstallmentForm = (today: ISODate, cardId: string | null = null, time = ''): InstallmentForm => ({
  cardId, description: '', amountMode: 'total', amount: '', count: '', purchaseDate: formatDateTR(today), purchaseTime: time, deferCycles: '',
  timing: 'new', currentSeq: '', inCardDebt: null,
});

export interface InstallmentInput {
  cardId: string;
  description: string;
  total: number | null;
  monthly: number | null;
  count: number;
  /** devam eden taksitte null: sunucu sıradaki taksitten hesaplar */
  purchaseDate: ISODate | null;
  /** SS:DD ya da null (düzenlemede kayıtlı saat korunur) */
  time: string | null;
  deferCycles: number;
  currentSeq: number | null;
  inCardDebt: boolean;
}

export function validateInstallment(f: InstallmentForm, debt?: CardDebt): Result<InstallmentInput, keyof InstallmentForm> {
  const errors: FieldErrors<keyof InstallmentForm> = {};
  if (!f.cardId) errors.cardId = msg('validation.installmentCard');
  const description = f.description.trim();
  if (!description) errors.description = msg('validation.installmentDescription');
  const amount = parseAmount(f.amount);
  if (amount == null || amount <= 0) errors.amount = f.amountMode === 'total' ? msg('validation.totalAmount') : msg('validation.monthlyAmount');
  const count = Number(f.count.trim());
  if (!/^\d{1,2}$/.test(f.count.trim()) || count < 1 || count > 60) errors.count = msg('validation.installmentCount');
  const ongoing = f.timing === 'ongoing';
  let currentSeq: number | null = null;
  if (ongoing) {
    currentSeq = Number(f.currentSeq.trim());
    if (!/^\d{1,2}$/.test(f.currentSeq.trim()) || currentSeq < 1 || (!errors.count && currentSeq > count)) errors.currentSeq = msg('validation.currentInstallment');
  }
  const purchaseDate = ongoing ? null : parseDateTR(f.purchaseDate);
  if (!ongoing && !purchaseDate) errors.purchaseDate = msg('validation.date');
  const t = ongoing ? { time: null, error: null } : optionalTime(f.purchaseTime);
  if (t.error) errors.purchaseTime = t.error;
  let deferCycles = 0;
  if (!ongoing && f.deferCycles.trim()) {
    deferCycles = Number(f.deferCycles.trim());
    if (!Number.isInteger(deferCycles) || deferCycles < 0 || deferCycles > 12) errors.deferCycles = msg('validation.deferCycles');
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      cardId: f.cardId!, description, count, purchaseDate, time: t.time, deferCycles, currentSeq,
      inCardDebt: cardDebtChoice(f, purchaseDate, debt).on,
      total: f.amountMode === 'total' ? amount : null, monthly: f.amountMode === 'monthly' ? amount : null,
    },
  };
}

/** Devam eden taksitte bu taksitle birlikte kalanlar; alanlar eksikse null */
export function ongoingLeft(f: InstallmentForm): { count: number; per: number; total: number } | null {
  const amount = parseAmount(f.amount);
  const n = Number(f.count);
  const seq = Number(f.currentSeq);
  if (f.timing !== 'ongoing' || !amount || !Number.isInteger(n) || !Number.isInteger(seq) || n < 1 || n > 60 || seq < 1 || seq > n) return null;
  const per = f.amountMode === 'total' ? Math.round((amount / n) * 100) / 100 : amount;
  const count = n - seq + 1;
  return { count, per, total: Math.round(per * count * 100) / 100 };
}

export async function addInstallmentPlan(db: Db, budgetId: string, i: InstallmentInput): Promise<string> {
  const { data, error } = await withEntryTime(db.rpc('add_installment_plan', {
    p_budget: budgetId, p_card: i.cardId, p_description: i.description, p_purchase_date: i.purchaseDate,
    p_count: i.count, p_total: i.total, p_monthly: i.monthly, p_defer_cycles: i.deferCycles,
    p_in_card_debt: i.inCardDebt, p_current_seq: i.currentSeq,
  }), i.time);
  if (error) throw new Error(error.message);
  return data as string;
}

export async function deleteInstallmentPlan(db: Db, planId: string): Promise<void> {
  const { error } = await db.from('installment_plans').delete().eq('id', planId);
  if (error) throw new Error(error.message);
}

export interface InstallmentRow {
  id: string;
  description: string;
  card_name: string;
  purchase_date: ISODate;
  /** SS:DD:SS; eski kayıtlarda boş */
  purchase_time?: string | null;
  total_amount: number;
  installment_count: number;
  per_installment: number;
  paid_count: number;
  remaining_amount: number;
  next_due: ISODate | null;
  status: 'active' | 'completed' | 'cancelled';
  card_account_id: string;
  entry_mode: 'total' | 'monthly' | 'each';
  monthly_amount: number | null;
  defer_cycles: number;
  /** karta girilen toplam borcun içinde */
  in_card_debt: boolean;
}

export async function fetchInstallments(db: Db, budgetId: string, today: ISODate): Promise<InstallmentRow[]> {
  const { data, error } = await db.rpc('installment_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return attachTimes(db, 'installment_plans', 'purchase_time', (data as InstallmentRow[]).map((r) => ({
    ...r, total_amount: Number(r.total_amount), per_installment: Number(r.per_installment), remaining_amount: Number(r.remaining_amount),
    monthly_amount: r.monthly_amount == null ? null : Number(r.monthly_amount),
  })));
}

// ---------------------------------------------------------------- harcama

/** Harcama, iade ya da tek seferlik gelir */
export type EntryKind = 'expense' | 'refund' | 'income';
export const entryKindKey: Record<EntryKind, MessageKey> = { expense: 'entry.kind.expense', refund: 'entry.kind.refund', income: 'entry.kind.income' };
/** Yeni kayıtta seçilebilen türler; iade harcamanın üzerinden yapılır */
export const newEntryKinds: EntryKind[] = ['expense', 'income'];

export interface ExpenseForm {
  kind: EntryKind;
  amount: string;
  accountId: string | null; // null: banka / nakit
  categoryId: string | null;
  occurredOn: string; // GG.AA.YYYY
  occurredTime: string; // SS:DD, boş olabilir
  description: string;
}
export const emptyExpenseForm = (today: ISODate, time = ''): ExpenseForm => ({
  kind: 'expense', amount: '', accountId: null, categoryId: null, occurredOn: formatDateTR(today), occurredTime: time, description: '',
});

/**
 * Saat, isteğin x-entry-time başlığıyla sunucuya gider; sunucu ilgili kayda yazar
 * (taksit, borç, planlı kalem ve transfer fonksiyonlarının imzası değişmeden).
 */
export function withEntryTime<T>(q: T, time: string | null | undefined): T {
  const b = q as unknown as { setHeader?: (name: string, value: string) => T };
  return time && typeof b.setHeader === 'function' ? b.setHeader('x-entry-time', time) : q;
}

/** Özet fonksiyonları saati döndürmediği için kayıtlı saatler tablodan ayrıca okunur (düzenleme formu için) */
export async function attachTimes<T extends { id: string }>(
  db: Db, table: 'installment_plans' | 'personal_debts' | 'planned_items', column: string, rows: T[],
): Promise<T[]> {
  if (!rows.length) return rows;
  const times = new Map<string, string | null>();
  for (let i = 0; i < rows.length; i += 100) {
    const { data, error } = await db.from(table).select(`id, ${column}`).in('id', rows.slice(i, i + 100).map((r) => r.id));
    if (error) return rows; // saat okunamazsa liste yine gösterilir
    for (const r of data as Record<string, string | null>[]) times.set(r.id as string, r[column] ?? null);
  }
  return rows.map((r) => ({ ...r, [column]: times.get(r.id) ?? null }));
}

/** İsteğe bağlı saat alanı: boşsa null, geçersizse hata */
export function optionalTime(raw: string | undefined): { time: string | null; error?: Msg } {
  if (!raw?.trim()) return { time: null };
  const time = parseTimeHM(raw);
  return time ? { time } : { time: null, error: msg('validation.time') };
}

/** "9:5" ya da "09:05" → "09:05"; geçersizse null */
export function parseTimeHM(s: string): string | null {
  const m = /^(\d{1,2})[:.](\d{1,2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export interface ExpenseInput {
  kind: EntryKind;
  amount: number;
  accountId: string | null;
  categoryId: string | null;
  occurredOn: ISODate;
  occurredTime: string | null;
  description: string | null;
}

export function validateExpense(f: ExpenseForm): Result<ExpenseInput, keyof ExpenseForm> {
  const errors: FieldErrors<keyof ExpenseForm> = {};
  const amount = parseAmount(f.amount);
  if (amount == null || amount <= 0) errors.amount = msg('validation.expenseAmount');
  if (f.kind === 'expense' && !f.categoryId) errors.categoryId = msg('validation.category');
  const occurredOn = parseDateTR(f.occurredOn);
  if (!occurredOn) errors.occurredOn = msg('validation.date');
  const occurredTime = f.occurredTime.trim() ? parseTimeHM(f.occurredTime) : null;
  if (f.occurredTime.trim() && !occurredTime) errors.occurredTime = msg('validation.time');
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind: f.kind, amount: amount!, accountId: f.accountId, categoryId: f.categoryId, occurredOn: occurredOn!, occurredTime,
      description: f.description.trim() || null,
    },
  };
}

export async function addExpense(db: Db, budgetId: string, e: ExpenseInput): Promise<string> {
  const { data, error } = await db.rpc('add_transaction', {
    p_budget: budgetId, p_kind: e.kind, p_amount: e.amount, p_occurred_on: e.occurredOn,
    p_account: e.accountId, p_category: e.categoryId, p_description: e.description, p_occurred_time: e.occurredTime,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function deleteTransaction(db: Db, id: string): Promise<void> {
  const { error } = await db.from('transactions').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export interface TransactionRow {
  id: string;
  kind: 'expense' | 'refund' | 'income' | 'transfer' | 'card_payment';
  occurred_on: ISODate;
  /** SS:DD; eski kayıtlarda boş */
  occurred_time: string | null;
  /** TL karşılığı (toplamlar bununla) */
  amount: number;
  /** hesabın para biriminde girilen tutar */
  original_amount: number;
  currency: string;
  description: string | null;
  category: string | null;
  account: string;
  is_card: boolean;
  category_id: string | null;
  /** Harcamanın yapıldığı hesap (kart, banka ya da nakit) */
  account_id: string | null;
  /** İade ise bağlı olduğu harcama */
  refund_of: string | null;
  /** Harcama ise iade edilen toplam ve kalan (hesabın para biriminde) */
  refunded: number;
  refundable: number;
  /** istatistik dışı hesapta: listede görünür, toplama girmez */
  excluded?: boolean;
}

/** Bir tarih aralığındaki harcama, iade ve tek seferlik gelirler, yeniden eskiye */
export async function fetchTransactions(db: Db, budgetId: string, from: ISODate, to: ISODate): Promise<TransactionRow[]> {
  const { data, error } = await db.from('transactions')
    .select('id, kind, occurred_on, occurred_time, amount, currency, amount_base, description, category_id, account_id, refund_of, categories(name), accounts!transactions_account_id_fkey(name, kind, exclude_from_stats)')
    .eq('budget_id', budgetId).in('kind', ['expense', 'refund', 'income']).is('deleted_at', null)
    .gte('occurred_on', from).lte('occurred_on', to)
    .order('occurred_on', { ascending: false }).order('occurred_time', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  const list = data as {
    id: string; kind: TransactionRow['kind']; occurred_on: ISODate; occurred_time: string | null; amount: number; currency: string; amount_base: number; description: string | null;
    category_id: string | null; account_id: string; refund_of: string | null;
    categories: { name: string } | null; accounts: { name: string; kind: string; exclude_from_stats: boolean } | null;
  }[];
  // Harcamaların iadeleri (başka dönemde de olabilir); id listesi parça parça sorgulanır
  const refunded = new Map<string, number>();
  const ids = list.filter((r) => r.kind === 'expense').map((r) => r.id);
  for (let i = 0; i < ids.length; i += 100) {
    const { data: refunds, error: rErr } = await db.from('transactions').select('refund_of, amount')
      .eq('kind', 'refund').is('deleted_at', null).in('refund_of', ids.slice(i, i + 100));
    if (rErr) throw new Error(rErr.message);
    for (const r of refunds as { refund_of: string; amount: number }[]) refunded.set(r.refund_of, (refunded.get(r.refund_of) ?? 0) + Number(r.amount));
  }
  return list.map((r) => ({
    id: r.id, kind: r.kind, occurred_on: r.occurred_on, occurred_time: r.occurred_time?.slice(0, 5) ?? null, amount: Number(r.amount_base), original_amount: Number(r.amount), currency: r.currency, description: r.description,
    category: r.categories?.name ?? null, account: r.accounts?.name ?? '', is_card: r.accounts?.kind === 'credit_card',
    category_id: r.category_id, account_id: r.account_id, refund_of: r.refund_of,
    excluded: r.accounts?.exclude_from_stats ?? false,
    refunded: refunded.get(r.id) ?? 0,
    refundable: r.kind === 'expense' ? Math.round((Number(r.amount) - (refunded.get(r.id) ?? 0)) * 100) / 100 : 0,
  }));
}

export interface CategoryOption { id: string; name: string }

// ---------------------------------------------------------------- iade

export interface RefundForm {
  mode: 'full' | 'partial';
  amount: string;
  occurredOn: string; // GG.AA.YYYY
  occurredTime: string; // SS:DD, boş olabilir
  description: string;
}
export const emptyRefundForm = (today: ISODate, time = ''): RefundForm => ({ mode: 'full', amount: '', occurredOn: formatDateTR(today), occurredTime: time, description: '' });

export interface RefundInput {
  /** null: kalanın tamamı */
  amount: number | null;
  occurredOn: ISODate;
  occurredTime: string | null;
  description: string | null;
}

/** remaining: harcamanın iade edilmemiş kısmı; spentOn: harcama tarihi */
export function validateRefund(f: RefundForm, remaining: number, spentOn: ISODate): Result<RefundInput, keyof RefundForm> {
  const errors: FieldErrors<keyof RefundForm> = {};
  let amount: number | null = null;
  if (f.mode === 'partial') {
    amount = parseAmount(f.amount);
    if (amount == null || amount <= 0) errors.amount = msg('validation.refundAmount');
    else if (amount > remaining) errors.amount = msg('validation.refundTooHigh');
    else if (amount === remaining) amount = null;
  }
  const occurredOn = parseDateTR(f.occurredOn);
  if (!occurredOn) errors.occurredOn = msg('validation.date');
  else if (occurredOn < spentOn) errors.occurredOn = msg('validation.refundBeforeExpense');
  const t = optionalTime(f.occurredTime);
  if (t.error) errors.occurredTime = t.error;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { amount, occurredOn: occurredOn!, occurredTime: t.time, description: f.description.trim() || null } };
}

export async function refundTransaction(db: Db, originalId: string, r: RefundInput): Promise<string> {
  const { data, error } = await withEntryTime(db.rpc('refund_transaction', {
    p_original: originalId, p_amount: r.amount, p_occurred_on: r.occurredOn, p_description: r.description,
  }), r.occurredTime);
  if (error) throw new Error(error.message);
  return data as string;
}

/** Gider (ya da gelir) kategorileri ağaç sırasıyla; alt kategoriler "Market › Manav" biçiminde */
export async function fetchExpenseCategories(db: Db, budgetId: string, kind: 'expense' | 'income' = 'expense'): Promise<CategoryOption[]> {
  const { data, error } = await db.rpc('category_tree', { p_budget: budgetId });
  if (error) throw new Error(error.message);
  const rows = data as { id: string; parent_id: string | null; kind: string; name: string }[];
  const names = new Map(rows.map((r) => [r.id, r.name]));
  return rows
    .filter((r) => r.kind === kind)
    .map((r) => ({ id: r.id, name: r.parent_id ? `${names.get(r.parent_id)} › ${r.name}` : r.name }));
}

export const fetchIncomeCategories = (db: Db, budgetId: string) => fetchExpenseCategories(db, budgetId, 'income');

/** Liste toplamları: harcama (iadeler düşülmüş) ve gelir ayrı; istatistik dışı kayıtlar sayılmaz */
export function entryTotals(rows: { kind: string; amount: number; excluded?: boolean }[]): { spent: number; income: number } {
  let spent = 0, income = 0;
  for (const r of rows) {
    if (r.excluded) continue;
    if (r.kind === 'income') income += r.amount;
    else if (r.kind === 'refund') spent -= r.amount;
    else spent += r.amount;
  }
  return { spent, income };
}

// ---------------------------------------------------------------- ekstre ödemesi

export type StatementPhase = 'open' | 'due' | 'overdue' | 'paid';

export const statementPhaseKey: Record<StatementPhase, MessageKey> = {
  open: 'statement.phase.open',
  due: 'statement.phase.due',
  overdue: 'statement.phase.overdue',
  paid: 'statement.phase.paid',
};

export interface StatementRow {
  id: string;
  card_account_id: string;
  card_name: string;
  statement_date: ISODate;
  due_date: ISODate;
  original_due_date: ISODate;
  total: number;
  min_payment: number;
  paid: number;
  remaining: number;
  phase: StatementPhase;
}

export async function fetchStatements(db: Db, budgetId: string, today: ISODate): Promise<StatementRow[]> {
  const { data, error } = await db.rpc('statement_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as StatementRow[]).map((r) => ({
    ...r, total: Number(r.total), min_payment: Number(r.min_payment), paid: Number(r.paid), remaining: Number(r.remaining),
  }));
}

/** amount null: kalanın tamamı; fromAccountId null: varsayılan banka/nakit hesabı */
export async function payStatement(db: Db, statementId: string, amount: number | null, paidOn?: ISODate, fromAccountId?: string | null, time?: string | null): Promise<void> {
  const { error } = await withEntryTime(db.rpc('pay_statement', {
    p_statement: statementId, p_amount: amount, ...(paidOn ? { p_paid_on: paidOn } : {}),
    ...(fromAccountId ? { p_from_account: fromAccountId } : {}),
  }), time);
  if (error) throw new Error(error.message);
}

export async function undoStatementPayment(db: Db, statementId: string): Promise<void> {
  const { error } = await db.rpc('undo_statement_payments', { p_statement: statementId });
  if (error) throw new Error(error.message);
}

export interface PaymentOption { key: 'full' | 'min'; labelKey: MessageKey; amount: number }

const toPaymentOptions = (full: number, min: number): PaymentOption[] => {
  const opts: PaymentOption[] = [{ key: 'full', labelKey: 'statement.payFull', amount: full }];
  if (min > 0 && min < full) opts.push({ key: 'min', labelKey: 'statement.payMin', amount: min });
  return opts;
};
const cents = (n: number) => Math.round(n * 100) / 100;
const minLeft = (s: Pick<StatementRow, 'min_payment' | 'paid'>) => Math.max(0, cents(s.min_payment - s.paid));

/** Ödeme seçenekleri: kalanın tamamı ve (kalandan küçükse) asgari tutarın kalanı */
export const paymentOptions = (s: Pick<StatementRow, 'remaining' | 'min_payment' | 'paid'>) => toPaymentOptions(s.remaining, minLeft(s));

/** Kartın kesilmiş ve ödenmemiş ekstrelerinin toplamına göre seçenekler; kesilmiş borç yoksa boş */
export function cardPaymentOptions(statements: StatementRow[], cardId: string): PaymentOption[] {
  const due = statements.filter((s) => s.card_account_id === cardId && (s.phase === 'due' || s.phase === 'overdue') && s.remaining > 0);
  if (!due.length) return [];
  return toPaymentOptions(cents(due.reduce((n, s) => n + s.remaining, 0)), cents(due.reduce((n, s) => n + Math.min(s.remaining, minLeft(s)), 0)));
}

// ---------------------------------------------------------------- fatura / düzenli ödeme tutarı

export type OccurrencePhase = 'upcoming' | 'due' | 'overdue' | 'done' | 'skipped';

export interface OccurrenceRow {
  id: string;
  item_id: string;
  kind: RecurringKind;
  name: string;
  account_name: string | null;
  on_card: boolean;
  due_date: ISODate;
  expected_amount: number | null;
  actual_amount: number | null;
  estimate_method: 'fixed' | 'avg3' | 'last' | 'same_month_last_year' | 'manual';
  phase: OccurrencePhase;
  currency?: string;
  /** dövizli kalemde döviz tutarı (ör. 20 USD); TL kalemde null */
  original_amount?: number | null;
}

/** Ekranda gösterilecek durum metni (gelir için "geldi", karttakiler için "ekstrede") */
export function occurrencePhaseKey(o: Pick<OccurrenceRow, 'phase' | 'kind' | 'on_card'>): MessageKey {
  switch (o.phase) {
    case 'done': return o.kind === 'income' ? 'occurrence.phase.received' : o.on_card ? 'occurrence.phase.onStatement' : 'occurrence.phase.paid';
    case 'skipped': return 'occurrence.phase.skipped';
    case 'overdue': return o.kind === 'income' ? 'occurrence.phase.notReceived' : 'occurrence.phase.overdue';
    case 'due': return o.kind === 'income' ? 'occurrence.phase.thisWeek' : 'occurrence.phase.dueThisWeek';
    default: return 'occurrence.phase.upcoming';
  }
}

export async function fetchOccurrences(db: Db, budgetId: string, today: ISODate): Promise<OccurrenceRow[]> {
  const { data, error } = await db.rpc('occurrence_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as OccurrenceRow[]).map((r) => ({
    ...r,
    expected_amount: r.expected_amount == null ? null : Number(r.expected_amount),
    actual_amount: r.actual_amount == null ? null : Number(r.actual_amount),
    original_amount: r.original_amount == null ? null : Number(r.original_amount),
  }));
}

/** Hesap hareketleri satırı: elle girilen işlem ya da gerçekleşen düzenli gelir / ödeme */
export type PeriodMovement =
  | { type: 'entry'; date: ISODate; row: TransactionRow }
  | { type: 'recurring'; date: ISODate; kind: 'income' | 'expense'; amount: number; row: OccurrenceRow };

/** Dönemin işlemleri ile geldi / ödendi (karttakilerde ekstreye işlendi) olan düzenli kayıtlar, yeniden eskiye */
export function periodMovements(rows: TransactionRow[], occurrences: OccurrenceRow[], start: ISODate, end: ISODate): PeriodMovement[] {
  const recurring = occurrences.flatMap((o): PeriodMovement[] => {
    const amount = o.actual_amount ?? o.expected_amount;
    if (o.phase !== 'done' || amount == null || o.due_date < start || o.due_date > end) return [];
    return [{ type: 'recurring', date: o.due_date, kind: o.kind === 'income' ? 'income' : 'expense', amount, row: o }];
  });
  // Sıralama kararlı: aynı günde işlemler kendi sırasıyla, düzenli kayıtlar arkalarından
  return [...rows.map((row): PeriodMovement => ({ type: 'entry', date: row.occurred_on, row })), ...recurring]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Gerçek tutarı kaydet; paid: ödendi / geldi (karttakilerde yalnızca tutar) */
export async function setOccurrenceAmount(db: Db, id: string, amount: number, paid = true): Promise<void> {
  const { error } = await db.rpc('set_occurrence_amount', { p_occurrence: id, p_amount: amount, p_paid: paid });
  if (error) throw new Error(error.message);
}

export async function skipOccurrence(db: Db, id: string): Promise<void> {
  const { error } = await db.rpc('skip_occurrence', { p_occurrence: id });
  if (error) throw new Error(error.message);
}

export async function resetOccurrence(db: Db, id: string): Promise<void> {
  const { error } = await db.rpc('reset_occurrence', { p_occurrence: id });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- düzenleme

/** Sayıyı form alanına Türkçe yazar: 1250.5 → "1250,5" */
export const amountText = (n: number | null | undefined) => (n == null ? '' : inputNumber(n));
const pctText = (r: number | null) => (r == null ? '' : inputNumber(Math.round(r * 10000) / 100));

export const cardFormFrom = (c: CardSummary): CardForm => ({
  name: c.name, dueDay: String(c.due_day), statementDay: c.statement_day ? String(c.statement_day) : '',
  creditLimit: amountText(c.credit_limit), last4: c.last4 ?? '', minRate: pctText(c.min_payment_rate),
});

export async function updateCard(db: Db, cardId: string, c: CardInput): Promise<void> {
  const { error } = await db.rpc('update_card', {
    p_card: cardId, p_name: c.name, p_due_day: c.dueDay, p_statement_day: c.statementDay,
    p_credit_limit: c.creditLimit, p_last4: c.last4, p_min_payment_rate: c.minPaymentRate,
  });
  if (error) throw new Error(error.message);
}

export const recurringFormFrom = (r: RecurringRow): RecurringForm => ({
  kind: r.kind, name: r.name, amount: amountText(r.amount), dayOfMonth: String(r.day_of_month),
  monthsCount: r.months_count ? String(r.months_count) : '', accountId: r.account_id,
  interval: r.interval_months ?? 1, firstDue: formatDateTR(r.next_due ?? r.start_date),
  isSubscription: !!r.is_subscription, chargeDay: r.charge_day ? String(r.charge_day) : '', currency: r.currency,
});

export async function updateRecurring(db: Db, itemId: string, r: RecurringInput): Promise<void> {
  const { error } = await db.rpc('update_recurring', {
    p_item: itemId, p_name: r.name, p_amount: r.amount, p_day_of_month: r.dayOfMonth,
    p_months_count: r.monthsCount, p_account: r.accountId, p_interval_months: r.intervalMonths,
    p_start_date: r.startDate, p_is_subscription: r.isSubscription, p_charge_day: r.chargeDay, p_currency: r.currency,
  });
  if (error) throw new Error(error.message);
}

/** defaultAccountId: formda varsayılan hesap null ile gösterilir */
export const expenseFormFrom = (t: TransactionRow, defaultAccountId?: string | null): ExpenseForm => ({
  kind: t.kind === 'refund' || t.kind === 'income' ? t.kind : 'expense', amount: amountText(t.original_amount),
  accountId: defaultAccountId && t.account_id === defaultAccountId ? null : t.account_id,
  categoryId: t.category_id, occurredOn: formatDateTR(t.occurred_on), occurredTime: t.occurred_time ?? '', description: t.description ?? '',
});

export async function updateExpense(db: Db, id: string, e: ExpenseInput): Promise<void> {
  const { error } = await db.rpc('update_transaction', {
    p_id: id, p_kind: e.kind, p_amount: e.amount, p_occurred_on: e.occurredOn,
    p_account: e.accountId, p_category: e.categoryId, p_description: e.description, p_occurred_time: e.occurredTime,
  });
  if (error) throw new Error(error.message);
}

export const installmentFormFrom = (i: InstallmentRow): InstallmentForm => ({
  cardId: i.card_account_id, description: i.description,
  amountMode: i.entry_mode === 'monthly' ? 'monthly' : 'total',
  amount: amountText(i.entry_mode === 'monthly' ? i.monthly_amount : i.total_amount),
  count: String(i.installment_count), purchaseDate: formatDateTR(i.purchase_date), purchaseTime: i.purchase_time?.slice(0, 5) ?? '',
  deferCycles: i.defer_cycles ? String(i.defer_cycles) : '',
  timing: 'new', currentSeq: '', inCardDebt: i.in_card_debt,
});

export async function updateInstallmentPlan(db: Db, planId: string, i: InstallmentInput): Promise<void> {
  const { error } = await withEntryTime(db.rpc('update_installment_plan', {
    p_plan: planId, p_card: i.cardId, p_description: i.description, p_purchase_date: i.purchaseDate,
    p_count: i.count, p_total: i.total, p_monthly: i.monthly, p_defer_cycles: i.deferCycles,
    p_in_card_debt: i.inCardDebt, p_current_seq: i.currentSeq,
  }), i.time);
  if (error) throw new Error(error.message);
}

export interface BudgetSettingsForm { name: string; periodStartDay: string }

export function validateBudgetSettings(f: BudgetSettingsForm): Result<{ name: string; periodStartDay: number }, keyof BudgetSettingsForm> {
  const errors: FieldErrors<keyof BudgetSettingsForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = msg('validation.budgetName');
  const day = parseDay(f.periodStartDay);
  if (day == null) errors.periodStartDay = msg('validation.periodStartDay');
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, periodStartDay: day! } };
}

export async function updateBudgetSettings(db: Db, budgetId: string, name: string, periodStartDay: number): Promise<void> {
  const { error } = await db.rpc('update_budget_settings', { p_budget: budgetId, p_name: name, p_period_start_day: periodStartDay });
  if (error) throw new Error(error.message);
}
