/**
 * Nakit ve vadesiz hesaplar, KMH, transfer, bakiye düzeltme ve günlük nakit akışı.
 */
import type { CardSummary } from './api.ts';
import type { ISODate } from './dates.ts';
import { formatDateTR, parseAmount, parseDateTR, parsePercent, withEntryTime, type FieldErrors } from './entries.ts';
import { BASE_CURRENCY } from './format.ts';
import { inputNumber } from './i18n/format.ts';
import { msg, type MessageKey } from './i18n/translate.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

export type LiquidKind = 'bank' | 'cash';
export const accountKindKey: Record<LiquidKind, MessageKey> = { bank: 'accounts.kind.bank', cash: 'accounts.kind.cash' };

export interface AccountRow {
  id: string;
  kind: LiquidKind;
  name: string;
  currency: string;
  /** hesabın kendi para biriminde */
  balance: number;
  /** TL karşılığı (kur yoksa null) */
  balance_base: number | null;
  overdraft_limit: number;
  overdraft_rate: number | null;
  balance_checked_on: ISODate | null;
  is_default: boolean;
  /** boşluksuz, büyük harf; yalnızca banka hesabında */
  iban: string | null;
  /** IBAN paylaşılırken gönderilen alıcı adı */
  iban_holder: string | null;
  /** KMH ödeme günü (ayın günü, 1–31) */
  overdraft_due_day: number | null;
  /** seçilen banka; null: otomatik */
  bank_code: string | null;
  /** toplamlara ve raporlara girmez */
  exclude_from_stats?: boolean;
  /** elle verilen sıra; null: hiç sıralanmadı */
  display_order?: number | null;
}

const n = (v: unknown) => (v == null ? 0 : Number(v));

type Extra = { id: string; iban: string | null; iban_holder: string | null; overdraft_due_day: number | null; bank_code?: string | null; exclude_from_stats?: boolean; display_order?: number | null };

export async function fetchAccounts(db: Db, budgetId: string, today: ISODate): Promise<AccountRow[]> {
  const [{ data, error }, ibans] = await Promise.all([
    db.rpc('account_overview', { p_budget: budgetId, p_today: today }),
    // IBAN tabloda; eski sunucuda sütun yoksa boş kalır
    db.from('accounts').select('id, iban, iban_holder, overdraft_due_day, bank_code, exclude_from_stats, display_order').eq('budget_id', budgetId).then(
      (r: { data: Extra[] | null; error: unknown }) => (r.error ? [] : r.data ?? []),
      () => [],
    ),
  ]);
  if (error) throw new Error(error.message);
  const byId = new Map((ibans as Extra[]).map((x) => [x.id, x]));
  return (data as AccountRow[]).map((a) => ({
    ...a, balance: n(a.balance), balance_base: a.balance_base == null ? null : Number(a.balance_base), overdraft_limit: n(a.overdraft_limit),
    overdraft_rate: a.overdraft_rate == null ? null : Number(a.overdraft_rate),
    iban: byId.get(a.id)?.iban ?? null, iban_holder: byId.get(a.id)?.iban_holder ?? null,
    overdraft_due_day: byId.get(a.id)?.overdraft_due_day ?? null,
    bank_code: byId.get(a.id)?.bank_code ?? null,
    exclude_from_stats: byId.get(a.id)?.exclude_from_stats ?? false,
    display_order: byId.get(a.id)?.display_order ?? null,
  }));
}

// ---------------------------------------------------------------- sıra, istatistik dışı, arşiv

/** Toplama giren hesapların TL karşılığı */
export const accountsTotal = (rows: AccountRow[]): number =>
  rows.reduce((s, a) => s + (a.exclude_from_stats ? 0 : Math.round((a.balance_base ?? (a.currency === BASE_CURRENCY ? a.balance : 0)) * 100)), 0) / 100;

/** Kullanıcı elle sıraladıysa gelen sıra korunur; sıralamadıysa verilen ölçüte göre dizilir */
export const userOrder = <T extends { display_order?: number | null }>(rows: T[], fallback: (a: T, b: T) => number): T[] =>
  rows.some((r) => r.display_order != null) ? rows : [...rows].sort(fallback);

/** Listede bir öğeyi başka bir yere taşır; sınır dışı hedef uca sabitlenir */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const target = Math.max(0, Math.min(list.length - 1, to));
  if (from < 0 || from >= list.length || from === target) return list;
  const out = [...list];
  out.splice(target, 0, ...out.splice(from, 1));
  return out;
}

export async function reorderAccounts(db: Db, budgetId: string, ids: string[]): Promise<void> {
  const { error } = await db.rpc('reorder_accounts', { p_budget: budgetId, p_ids: ids });
  if (error) throw new Error(error.message);
}

export async function setAccountExcluded(db: Db, accountId: string, excluded: boolean): Promise<void> {
  const { error } = await db.rpc('set_account_excluded', { p_account: accountId, p_excluded: excluded });
  if (error) throw new Error(error.message);
}

/** Borcu ya da bağlı ödemesi olan hesap / kart sunucuda reddedilir */
export async function setAccountArchived(db: Db, accountId: string, archived: boolean): Promise<void> {
  const { error } = await db.rpc('set_account_archived', { p_account: accountId, p_archived: archived });
  if (error) throw new Error(error.message);
}

export interface ArchivedAccount { id: string; name: string; kind: LiquidKind | 'credit_card' | 'party'; bank_code: string | null }

/** Arşivdeki hesaplar, kartlar ve cariler (vadeli hesaplar hariç), ada göre */
export async function fetchArchived(db: Db, budgetId: string, kinds: ArchivedAccount['kind'][] = ['bank', 'cash', 'credit_card', 'party']): Promise<ArchivedAccount[]> {
  const { data, error } = await db.from('accounts').select('id, name, kind, bank_code').eq('budget_id', budgetId)
    .eq('is_archived', true).in('kind', kinds).is('deleted_at', null).order('name');
  if (error) throw new Error(error.message);
  return data as ArchivedAccount[];
}

// ---------------------------------------------------------------- IBAN

/** Boşluk ve tireleri atar, büyük harfe çevirir */
export const normalizeIban = (raw: string) => raw.replace(/[\s-]/g, '').toUpperCase();

/** Biçim ve sağlama (mod 97); TR IBAN'ı 26 karakter */
export function isValidIban(raw: string): boolean {
  const s = normalizeIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith('TR') && s.length !== 26) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let r = 0;
  for (const ch of moved) {
    const d = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const c of d) r = (r * 10 + Number(c)) % 97;
  }
  return r === 1;
}

/** Dörtlü gruplar: TR33 0006 1005 … */
export const formatIban = (iban: string) => normalizeIban(iban).replace(/(.{4})(?=.)/g, '$1 ');

/** Paylaşılan metin: hesap adı, alıcı ve IBAN */
export function ibanShareText(a: Pick<AccountRow, 'name' | 'iban' | 'iban_holder'>, t: (key: 'accounts.ibanShareHolder', p: { holder: string }) => string): string {
  return [a.iban_holder ? t('accounts.ibanShareHolder', { holder: a.iban_holder }) : null, `IBAN: ${formatIban(a.iban ?? '')}`, a.name]
    .filter(Boolean).join('\n');
}

/** "-1.250,50" gibi eksi bakiyeleri de kabul eder (KMH kullanımı) */
export function parseSignedAmount(raw: string): number | null {
  const s = raw.trim();
  const neg = /^[-−]/.test(s);
  const v = parseAmount(neg ? s.slice(1) : s);
  return v == null ? null : neg ? -v : v;
}

// ---------------------------------------------------------------- hesap formu

export interface AccountForm {
  kind: LiquidKind;
  name: string;
  balance: string;
  overdraftLimit: string;
  overdraftRate: string; // aylık %, isteğe bağlı
  currency: string;
  /** yalnızca banka hesabında; eski formlar göndermeyebilir */
  iban?: string;
  ibanHolder?: string;
  /** KMH ödeme günü, isteğe bağlı */
  overdraftDueDay?: string;
}
export const emptyAccountForm = (kind: LiquidKind = 'bank'): AccountForm => ({
  kind, name: '', balance: '', overdraftLimit: '', overdraftRate: '', currency: BASE_CURRENCY, iban: '', ibanHolder: '', overdraftDueDay: '',
});

const txt = (v: number | null) => (v == null || v === 0 ? '' : inputNumber(v));
export const accountFormFrom = (a: AccountRow): AccountForm => ({
  kind: a.kind, name: a.name, balance: inputNumber(a.balance),
  overdraftLimit: txt(a.overdraft_limit),
  overdraftRate: a.overdraft_rate == null ? '' : inputNumber(Math.round(a.overdraft_rate * 10000) / 100),
  currency: a.currency,
  iban: a.iban ? formatIban(a.iban) : '', ibanHolder: a.iban_holder ?? '',
  overdraftDueDay: a.overdraft_due_day == null ? '' : String(a.overdraft_due_day),
});

export interface AccountInput {
  kind: LiquidKind;
  name: string;
  balance: number;
  overdraftLimit: number;
  overdraftRate: number | null;
  currency: string;
  /** normalize edilmiş IBAN; yalnızca banka hesabında */
  iban: string | null;
  ibanHolder: string | null;
  /** KMH ödeme günü; yalnızca banka hesabında */
  overdraftDueDay: number | null;
}

export function validateAccount(f: AccountForm): Result<AccountInput, keyof AccountForm> {
  const errors: FieldErrors<keyof AccountForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = f.kind === 'cash' ? msg('validation.cashName') : msg('validation.bankName');
  let balance = 0;
  if (f.balance.trim()) {
    const b = parseSignedAmount(f.balance);
    if (b == null) errors.balance = msg('validation.balance');
    else balance = b;
  }
  let overdraftLimit = 0;
  let overdraftRate: number | null = null;
  if (f.kind === 'bank') {
    if (f.overdraftLimit.trim()) {
      const l = parseAmount(f.overdraftLimit);
      if (l == null) errors.overdraftLimit = msg('validation.overdraftLimit');
      else overdraftLimit = l;
    }
    const r = parsePercent(f.overdraftRate);
    if (Number.isNaN(r)) errors.overdraftRate = msg('validation.interestRate');
    else overdraftRate = r;
  }
  if (f.kind === 'cash' && balance < 0) errors.balance = msg('validation.cashNegative');
  const iban = f.kind === 'bank' && (f.iban ?? '').trim() ? normalizeIban(f.iban ?? '') : null;
  if (iban && !isValidIban(iban)) errors.iban = msg('validation.iban');
  const ibanHolder = f.kind === 'bank' ? (f.ibanHolder ?? '').trim().slice(0, 120) || null : null;
  let overdraftDueDay: number | null = null;
  const dd = f.kind === 'bank' ? (f.overdraftDueDay ?? '').trim() : '';
  if (dd) {
    const d = /^\d{1,2}$/.test(dd) ? Number(dd) : NaN;
    if (!(d >= 1 && d <= 31)) errors.overdraftDueDay = msg('validation.overdraftDueDay');
    else overdraftDueDay = d;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { kind: f.kind, name, balance, overdraftLimit, overdraftRate, currency: f.currency || BASE_CURRENCY, iban, ibanHolder, overdraftDueDay } };
}

export async function addAccount(db: Db, budgetId: string, a: AccountInput): Promise<string> {
  const { data, error } = await db.rpc('add_account', {
    p_budget: budgetId, p_kind: a.kind, p_name: a.name, p_balance: a.balance,
    p_overdraft_limit: a.overdraftLimit, p_overdraft_rate: a.overdraftRate, p_currency: a.currency,
  });
  if (error) throw new Error(error.message);
  if (a.iban || a.ibanHolder) await setAccountIban(db, data as string, a.iban, a.ibanHolder);
  if (a.overdraftDueDay != null) await setOverdraftDueDay(db, data as string, a.overdraftDueDay);
  return data as string;
}

/** KMH ödeme günü; null temizler */
export async function setOverdraftDueDay(db: Db, accountId: string, day: number | null): Promise<void> {
  const { error } = await db.rpc('set_account_overdraft_due_day', { p_account: accountId, p_day: day });
  if (error) throw new Error(error.message);
}

/** IBAN ve alıcı adını kaydeder; boş değer temizler */
export async function setAccountIban(db: Db, accountId: string, iban: string | null, holder: string | null): Promise<void> {
  const { error } = await db.rpc('set_account_iban', { p_account: accountId, p_iban: iban, p_holder: holder });
  if (error) throw new Error(error.message);
}

/** Ad, KMH ve para birimi (yalnızca hareketsiz hesapta); bakiye değiştiyse "bakiyeyi güncelle" ayrıca çağrılır */
export async function updateAccount(db: Db, account: AccountRow, a: AccountInput): Promise<void> {
  const { error } = await db.rpc('update_account', {
    p_account: account.id, p_name: a.name, p_overdraft_limit: a.overdraftLimit, p_overdraft_rate: a.overdraftRate,
    p_currency: a.currency === account.currency ? null : a.currency,
  });
  if (error) throw new Error(error.message);
  if (account.kind === 'bank' && ((a.iban ?? null) !== account.iban || (a.ibanHolder ?? null) !== account.iban_holder)) {
    await setAccountIban(db, account.id, a.iban, a.ibanHolder);
  }
  if (account.kind === 'bank' && (a.overdraftDueDay ?? null) !== account.overdraft_due_day) {
    await setOverdraftDueDay(db, account.id, a.overdraftDueDay ?? null);
  }
  if (Math.abs(a.balance - account.balance) >= 0.005) await setAccountBalance(db, account.id, a.balance);
}

export async function setAccountBalance(db: Db, accountId: string, balance: number): Promise<void> {
  const { error } = await db.rpc('set_account_balance', { p_account: accountId, p_balance: balance });
  if (error) throw new Error(error.message);
}

/** Hesabı ve hesaptaki işlemleri siler; düzenli kalemler varsayılan hesaba düşer */
export async function deleteAccount(db: Db, accountId: string): Promise<void> {
  const { error } = await db.from('accounts').delete().eq('id', accountId);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- transfer

export interface TransferForm {
  fromId: string | null;
  toId: string | null;
  amount: string;
  date: string;
  description: string;
}
export const emptyTransferForm = (today: ISODate): TransferForm => ({
  fromId: null, toId: null, amount: '', date: formatDateTR(today), description: '',
});

export function validateTransfer(f: TransferForm): Result<{ fromId: string; toId: string; amount: number; date: ISODate; description: string | null }, keyof TransferForm> {
  const errors: FieldErrors<keyof TransferForm> = {};
  if (!f.fromId) errors.fromId = msg('validation.fromAccount');
  if (!f.toId) errors.toId = msg('validation.toAccount');
  if (f.fromId && f.toId && f.fromId === f.toId) errors.toId = msg('validation.differentAccounts');
  const amount = parseAmount(f.amount);
  if (amount == null || amount <= 0) errors.amount = msg('validation.amount');
  const date = parseDateTR(f.date);
  if (!date) errors.date = msg('validation.date');
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { fromId: f.fromId!, toId: f.toId!, amount: amount!, date: date!, description: f.description.trim() || null } };
}

export async function addTransfer(
  db: Db, t: { fromId: string; toId: string; amount: number; date: ISODate; time?: string | null; description: string | null; counterAmount?: number | null },
): Promise<void> {
  const { error } = await withEntryTime(db.rpc('add_transfer', {
    p_from: t.fromId, p_to: t.toId, p_amount: t.amount, p_occurred_on: t.date, p_description: t.description,
    p_counter_amount: t.counterAmount ?? null,
  }), t.time);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- hesap seçimi (formlar)

/**
 * Formlardaki "Nereden ödendi / nereye yattı" seçenekleri. Varsayılan hesap `null` değeriyle temsil edilir
 * (sunucu null'u varsayılan hesaba yazar), böylece eski kayıtlar ve yeni bütçeler aynı çalışır.
 */
export function accountChoices(
  liquid: AccountRow[], cards: CardSummary[] = [],
  opts: { cards?: boolean; baseOnly?: boolean; /** baseOnly ile: bu dövizdeki hesaplar da seçilebilir */ currency?: string; /** hiç hesap yoksa gösterilen seçenek, ör. t('accounts.bankOrCash') */ fallbackLabel?: string; /** düzenlenen kaydın hesabı; arşivdeyse listede yoktur, yine de seçili görünür */ current?: { id: string; name: string; currency: string } | null } = { cards: true },
): { value: string | null; label: string; currency: string }[] {
  // Düzenli kalem, kredi ve planlı kalemler yalnızca TL hesaplarla çalışır
  const pool = opts.baseOnly ? liquid.filter((a) => a.currency === BASE_CURRENCY || a.currency === opts.currency) : liquid;
  const base = pool.length
    ? pool.map((a) => ({ value: a.is_default ? null : a.id, label: a.currency === BASE_CURRENCY ? a.name : `${a.name} (${a.currency})`, currency: a.currency }))
    : [{ value: null, label: opts.fallbackLabel ?? 'Bank / cash', currency: BASE_CURRENCY }];
  const all = opts.cards ? [...base, ...cards.map((c) => ({ value: c.id as string | null, label: c.name, currency: BASE_CURRENCY }))] : base;
  const cur = opts.current;
  return cur && !liquid.some((a) => a.id === cur.id) && !cards.some((c) => c.id === cur.id)
    ? [...all, { value: cur.id, label: cur.name, currency: cur.currency }] : all;
}

// ---------------------------------------------------------------- nakit akışı

export interface CashFlowRow {
  day: ISODate;
  kind: string;
  title: string;
  amount: number;
  balance: number;
}

export async function fetchCashFlow(db: Db, budgetId: string, from: ISODate, days = 45): Promise<CashFlowRow[]> {
  const { data, error } = await db.rpc('cash_flow', { p_budget: budgetId, p_from: from, p_days: days });
  if (error) throw new Error(error.message);
  return (data as CashFlowRow[]).map((r) => ({ ...r, amount: n(r.amount), balance: n(r.balance) }));
}

export async function fetchLiquidity(db: Db, budgetId: string, today: ISODate): Promise<{ balance: number; overdraftLimit: number }> {
  const { data, error } = await db.rpc('liquidity', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  const r = (data as { balance: number; overdraft_limit: number }[])[0];
  return { balance: n(r?.balance), overdraftLimit: n(r?.overdraft_limit) };
}

export type CashAlertLevel = 'ok' | 'overdraft' | 'over_limit';

export interface CashAlert {
  level: CashAlertLevel;
  /** En düşük bakiye ve günü (akış boşsa başlangıç bakiyesi) */
  minBalance: number;
  minDay: ISODate | null;
  /** İlk eksiye düşülen gün */
  firstNegativeDay: ISODate | null;
}

/** Nakit akışına göre uyarı: eksiye düşüyor mu, KMH limitini aşıyor mu */
export function cashFlowAlert(rows: CashFlowRow[], startBalance: number, overdraftLimit: number): CashAlert {
  let minBalance = startBalance;
  let minDay: ISODate | null = null;
  let firstNegativeDay: ISODate | null = null;
  for (const r of rows) {
    if (r.balance < minBalance) {
      minBalance = r.balance;
      minDay = r.day;
    }
    if (r.balance < 0 && !firstNegativeDay) firstNegativeDay = r.day;
  }
  const level: CashAlertLevel = minBalance < -overdraftLimit ? 'over_limit' : minBalance < 0 ? 'overdraft' : 'ok';
  return { level, minBalance, minDay, firstNegativeDay };
}
