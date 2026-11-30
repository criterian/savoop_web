/**
 * Kart, gelir ve fatura girişi: form doğrulaması (web ve mobil aynı kuralları kullanır)
 * ve Supabase fonksiyon çağrıları.
 */
import type { ISODate } from './dates.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };

export type RecurringKind = 'income' | 'fixed_expense' | 'variable_expense';

export const recurringKindLabel: Record<RecurringKind, string> = {
  income: 'Gelir',
  fixed_expense: 'Sabit gider',
  variable_expense: 'Değişken fatura',
};

/** "12.500", "12500,75", "1.250,5 ₺" → sayı; geçersizse null */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/[₺\s]/g, '');
  if (!s) return null;
  // Türkçe biçim: nokta binlik, virgül ondalık. Yalnız nokta ve 3 hane sonrası yoksa ondalık kabul edilir.
  let normalized: string;
  if (s.includes(',')) normalized = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) normalized = s.replace(/\./g, '');
  else normalized = s;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Yüzde girişi: "40" → 0.4; boş → null; geçersiz → NaN */
export function parsePercent(raw: string): number | null {
  const s = raw.replace('%', '').trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n / 100 : NaN;
}

function parseDay(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d{1,2}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 31 ? n : null;
}

export type FieldErrors<K extends string> = Partial<Record<K, string>>;
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

// ---------------------------------------------------------------- kart

export interface CardForm {
  name: string;
  dueDay: string;
  statementDay: string;
  creditLimit: string;
  last4: string;
}
export const emptyCardForm: CardForm = { name: '', dueDay: '', statementDay: '', creditLimit: '', last4: '' };

export interface CardInput {
  name: string;
  dueDay: number;
  statementDay: number | null;
  creditLimit: number | null;
  last4: string | null;
}

export function validateCard(f: CardForm): Result<CardInput, keyof CardForm> {
  const errors: FieldErrors<keyof CardForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = 'Kartına bir ad ver (ör. Bonus, Maaş Kartı).';
  const dueDay = parseDay(f.dueDay);
  if (dueDay == null) errors.dueDay = 'Son ödeme günü 1 ile 31 arasında olmalı.';
  let statementDay: number | null = null;
  if (f.statementDay.trim()) {
    statementDay = parseDay(f.statementDay);
    if (statementDay == null) errors.statementDay = 'Kesim günü 1 ile 31 arasında olmalı.';
  }
  let creditLimit: number | null = null;
  if (f.creditLimit.trim()) {
    creditLimit = parseAmount(f.creditLimit);
    if (creditLimit == null) errors.creditLimit = 'Limiti rakamla yaz (ör. 80.000).';
  }
  const last4 = f.last4.trim() || null;
  if (last4 && !/^\d{4}$/.test(last4)) errors.last4 = 'Son 4 hane yalnızca 4 rakam olmalı.';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, dueDay: dueDay!, statementDay, creditLimit, last4 } };
}

export async function addCard(db: Db, budgetId: string, c: CardInput): Promise<string> {
  const { data, error } = await db.rpc('add_card', {
    p_budget: budgetId, p_name: c.name, p_due_day: c.dueDay, p_statement_day: c.statementDay,
    p_credit_limit: c.creditLimit, p_last4: c.last4,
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
}
export const emptyRecurringForm = (kind: RecurringKind): RecurringForm => ({
  kind, name: '', amount: '', dayOfMonth: '', monthsCount: '', accountId: null,
});

export interface RecurringInput {
  kind: RecurringKind;
  name: string;
  amount: number;
  dayOfMonth: number;
  monthsCount: number | null;
  accountId: string | null;
}

export function validateRecurring(f: RecurringForm): Result<RecurringInput, keyof RecurringForm> {
  const errors: FieldErrors<keyof RecurringForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = f.kind === 'income' ? 'Gelire bir ad ver (ör. Maaş).' : 'Bir ad ver (ör. Kira, Elektrik).';
  const amount = parseAmount(f.amount);
  if (amount == null || amount <= 0) {
    errors.amount = f.kind === 'variable_expense' ? 'Ortalama bir tutar yaz; gerçek faturalar girildikçe güncellenir.' : 'Tutarı rakamla yaz (ör. 22.000).';
  }
  const dayOfMonth = parseDay(f.dayOfMonth);
  if (dayOfMonth == null) errors.dayOfMonth = 'Ayın günü 1 ile 31 arasında olmalı.';
  let monthsCount: number | null = null;
  if (f.monthsCount.trim()) {
    const n = Number(f.monthsCount.trim());
    if (!Number.isInteger(n) || n < 1 || n > 600) errors.monthsCount = 'Ay sayısı 1 ile 600 arasında olmalı; süresizse boş bırak.';
    else monthsCount = n;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { kind: f.kind, name, amount: amount!, dayOfMonth: dayOfMonth!, monthsCount, accountId: f.accountId } };
}

export async function addRecurring(db: Db, budgetId: string, r: RecurringInput, startDate?: ISODate): Promise<string> {
  const { data, error } = await db.rpc('add_recurring', {
    p_budget: budgetId, p_kind: r.kind, p_name: r.name, p_amount: r.amount, p_day_of_month: r.dayOfMonth,
    p_months_count: r.monthsCount, p_account: r.accountId, ...(startDate ? { p_start_date: startDate } : {}),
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
  next_due: ISODate | null;
  next_amount: number | null;
  remaining: number;
}

export async function fetchRecurring(db: Db, budgetId: string, today: ISODate): Promise<RecurringRow[]> {
  const { data, error } = await db.rpc('recurring_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as RecurringRow[]).map((r) => ({
    ...r, amount: Number(r.amount), next_amount: r.next_amount == null ? null : Number(r.next_amount),
  }));
}

/** Supabase hata mesajını kullanıcıya gösterilecek Türkçe metne çevirir */
export function entryErrorMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/yetkin yok|row-level security/i.test(m)) return 'Bu bütçeye ekleme yetkin yok.';
  if (/fetch|network/i.test(m)) return 'Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.';
  if (/gerekli|olmalı|ait değil/.test(m)) return m.charAt(0).toUpperCase() + m.slice(1) + '.';
  return 'Kaydedilemedi. Biraz sonra tekrar dene.';
}
