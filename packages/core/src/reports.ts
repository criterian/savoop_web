/**
 * İşlemler ekranı: bütün hesap hareketleri, filtreler ve filtreye göre özet.
 * Filtreleme ve toplamlar sunucuda (transaction_list / transaction_summary); burada filtre modeli,
 * hazır tarih aralıkları, URL'ye yazma ve günlere göre gruplama.
 */
import { addDays, budgetPeriod, type ISODate } from './dates.ts';
import { entryErrorMessage, formatDateTR, parseAmount, parseDateTR, recurringKindKey, type OccurrenceRow, type RecurringKind } from './entries.ts';
import type { I18n } from './i18n/index.ts';
import type { Format } from './i18n/format.ts';
import { msg, type MessageKey, type Msg, type Translate } from './i18n/translate.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };

export type TxnKind = 'expense' | 'income' | 'refund' | 'transfer' | 'card_payment';
export const txnKindKey: Record<TxnKind, MessageKey> = {
  expense: 'txn.kind.expense', income: 'txn.kind.income', refund: 'txn.kind.refund', transfer: 'txn.kind.transfer', card_payment: 'txn.kind.card_payment',
};
export const txnKinds: TxnKind[] = ['expense', 'income', 'refund', 'transfer', 'card_payment'];

export type PeriodPreset = 'period' | 'prev_period' | 'month' | 'last30' | 'year' | 'all' | 'custom';
export const periodPresetKey: Record<PeriodPreset, MessageKey> = {
  period: 'period.preset.period', prev_period: 'period.preset.prev_period', month: 'period.preset.month', last30: 'period.preset.last30', year: 'period.preset.year', all: 'period.preset.all', custom: 'period.preset.custom',
};
export const periodPresets: PeriodPreset[] = ['period', 'prev_period', 'month', 'last30', 'year', 'all', 'custom'];

export interface TransactionFilter {
  preset: PeriodPreset;
  /** GG.AA.YYYY; yalnızca "Özel"de kullanılır */
  from: string;
  to: string;
  kinds: TxnKind[];
  accounts: string[];
  /** Ana kategori seçilirse alt kategorileri de kapsar */
  categories: string[];
  search: string;
  /** TL; boş olabilir */
  min: string;
  max: string;
  member: string | null;
}

export const emptyTransactionFilter = (): TransactionFilter => ({
  preset: 'period', from: '', to: '', kinds: [], accounts: [], categories: [], search: '', min: '', max: '', member: null,
});

/** Tarih dışındaki filtrelerin sayısı (Filtrele düğmesindeki rozet) */
export function activeFilterCount(f: TransactionFilter): number {
  return (f.kinds.length ? 1 : 0) + (f.accounts.length ? 1 : 0) + (f.categories.length ? 1 : 0)
    + (f.search.trim() ? 1 : 0) + (f.min.trim() || f.max.trim() ? 1 : 0) + (f.member ? 1 : 0);
}

/** Hazır aralığın tarihleri; "Tümü"nde ikisi de null */
export function presetRange(f: Pick<TransactionFilter, 'preset' | 'from' | 'to'>, periodStartDay: number, today: ISODate): { from: ISODate | null; to: ISODate | null } {
  switch (f.preset) {
    case 'period': {
      const p = budgetPeriod(periodStartDay, today);
      return { from: p.start, to: p.end };
    }
    case 'prev_period': {
      const cur = budgetPeriod(periodStartDay, today);
      const p = budgetPeriod(periodStartDay, addDays(cur.start, -1));
      return { from: p.start, to: p.end };
    }
    case 'month':
      return { from: `${today.slice(0, 7)}-01` as ISODate, to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01` as ISODate, to: today };
    case 'custom':
      return { from: parseDateTR(f.from), to: parseDateTR(f.to) };
    default:
      return { from: null, to: null };
  }
}

function rpcArgs(budgetId: string, f: TransactionFilter, periodStartDay: number, today: ISODate) {
  const { from, to } = presetRange(f, periodStartDay, today);
  return {
    p_budget: budgetId, p_from: from, p_to: to,
    p_kinds: f.kinds.length ? f.kinds : null,
    p_accounts: f.accounts.length ? f.accounts : null,
    p_categories: f.categories.length ? f.categories : null,
    p_search: f.search.trim() || null,
    p_min: f.min.trim() ? parseAmount(f.min) : null,
    p_max: f.max.trim() ? parseAmount(f.max) : null,
    p_member: f.member,
    p_recurring: true,
  };
}

export interface TransactionListRow {
  id: string;
  kind: TxnKind;
  occurred_on: ISODate;
  occurred_time: string | null;
  /** hesabın para biriminde */
  amount: number;
  currency: string;
  /** TL karşılığı */
  amount_base: number;
  counter_amount: number | null;
  description: string | null;
  category_id: string | null;
  category: string | null;
  account_id: string;
  account: string;
  account_kind: string;
  /** transfer ve kart ödemesinde karşı hesap */
  counter_account: string | null;
  created_by_name: string | null;
  refund_of: string | null;
  occurrence_id: string | null;
  /** Geldi / ödendi işaretli düzenli kayıtsa türü (id = tekrar kaydı); elle girilen işlemde null */
  recurring_kind: RecurringKind | null;
}

/** Düzenli satırın düzenleme formu için tekrar kaydı; elle girilen işlemde null */
export function occurrenceOf(r: TransactionListRow): OccurrenceRow | null {
  if (!r.recurring_kind) return null;
  return {
    id: r.id, item_id: '', kind: r.recurring_kind, name: r.description ?? '', account_name: r.account || null, on_card: r.account_kind === 'credit_card',
    due_date: r.occurred_on, expected_amount: null, actual_amount: r.amount_base, estimate_method: 'manual', phase: 'done',
  };
}

export interface TransactionSummary {
  count: number;
  /** iadeler düşülmüş */
  expense: number;
  income: number;
  /** transfer ve kart ödemeleri (iç hareket; gider / gelire katılmaz) */
  transfers: number;
  byCategory: { categoryId: string | null; name: string; amount: number }[];
  /** hesaba / karta göre gider */
  byAccount: { accountId: string; name: string; kind: string; amount: number }[];
}

export const TRANSACTION_PAGE = 50;

export async function fetchTransactionList(
  db: Db, budgetId: string, f: TransactionFilter, periodStartDay: number, today: ISODate, offset = 0, limit = TRANSACTION_PAGE,
): Promise<TransactionListRow[]> {
  const { data, error } = await db.rpc('transaction_list', { ...rpcArgs(budgetId, f, periodStartDay, today), p_limit: limit, p_offset: offset });
  if (error) throw new Error(error.message);
  return (data as TransactionListRow[]).map((r) => ({
    ...r, account: r.account ?? '', amount: Number(r.amount), amount_base: Number(r.amount_base),
    counter_amount: r.counter_amount == null ? null : Number(r.counter_amount),
    occurred_time: r.occurred_time ? r.occurred_time.slice(0, 5) : null,
  }));
}

export const RECENT_TRANSACTIONS = 20;

/** Özet: bugüne kadarki son işlemler, yeniden eskiye (ileri tarihli kayıtlar girmez) */
export const fetchRecentTransactions = (db: Db, budgetId: string, periodStartDay: number, today: ISODate) =>
  fetchTransactionList(db, budgetId, { ...emptyTransactionFilter(), preset: 'custom', to: formatDateTR(today) }, periodStartDay, today, 0, RECENT_TRANSACTIONS);

export async function fetchTransactionSummary(
  db: Db, budgetId: string, f: TransactionFilter, periodStartDay: number, today: ISODate,
): Promise<TransactionSummary> {
  const { data, error } = await db.rpc('transaction_summary', rpcArgs(budgetId, f, periodStartDay, today));
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as {
    count?: number; expense?: number; income?: number; transfers?: number;
    by_category?: { category_id: string | null; name: string; amount: number }[];
    by_account?: { account_id: string; name: string; kind: string; amount: number }[];
  };
  return {
    count: Number(d.count ?? 0), expense: Number(d.expense ?? 0), income: Number(d.income ?? 0), transfers: Number(d.transfers ?? 0),
    byCategory: (d.by_category ?? []).map((c) => ({ categoryId: c.category_id, name: c.name, amount: Number(c.amount) })),
    byAccount: (d.by_account ?? []).map((a) => ({ accountId: a.account_id, name: a.name, kind: a.kind, amount: Number(a.amount) })),
  };
}

// ---------------------------------------------------------------- zaman içinde ve karşılaştırma

export type TrendBucket = 'day' | 'week' | 'month';
export interface TrendPoint { start: ISODate; expense: number; income: number }

const DAY_MS = 86_400_000;
const daysBetween = (a: ISODate, b: ISODate) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS) + 1;

/** Aralık uzunluğuna göre çubuk dilimi: 31 güne kadar gün, 120 güne kadar hafta, sonrası ay */
export function bucketFor(from: ISODate | null, to: ISODate | null): TrendBucket {
  if (!from || !to) return 'month';
  const n = daysBetween(from, to);
  return n <= 31 ? 'day' : n <= 120 ? 'week' : 'month';
}

export async function fetchTransactionTrend(
  db: Db, budgetId: string, f: TransactionFilter, periodStartDay: number, today: ISODate,
): Promise<{ bucket: TrendBucket; points: TrendPoint[] }> {
  const args = rpcArgs(budgetId, f, periodStartDay, today);
  const bucket = bucketFor(args.p_from, args.p_to);
  const { data, error } = await db.rpc('transaction_trend', { ...args, p_bucket: bucket });
  if (error) throw new Error(error.message);
  return {
    bucket,
    points: (data as { bucket: ISODate; expense: number; income: number }[]).map((r) => ({
      start: r.bucket, expense: Number(r.expense), income: Number(r.income),
    })),
  };
}

/** Hemen önceki aynı uzunluktaki aralık (karşılaştırma için); aralık yoksa null */
export function previousRange(from: ISODate | null, to: ISODate | null): { from: ISODate; to: ISODate } | null {
  if (!from || !to || to < from) return null;
  const n = daysBetween(from, to);
  return { from: addDays(from, -n), to: addDays(from, -1) };
}

/** Aynı filtrelerle önceki aynı süre */
export async function fetchTransactionComparison(
  db: Db, budgetId: string, f: TransactionFilter, periodStartDay: number, today: ISODate,
): Promise<{ from: ISODate; to: ISODate; expense: number; income: number } | null> {
  const cur = presetRange(f, periodStartDay, today);
  const prev = previousRange(cur.from, cur.to);
  if (!prev) return null;
  const { data, error } = await db.rpc('transaction_summary', { ...rpcArgs(budgetId, f, periodStartDay, today), p_from: prev.from, p_to: prev.to });
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as { expense?: number; income?: number };
  return { ...prev, expense: Number(d.expense ?? 0), income: Number(d.income ?? 0) };
}

/** Yüzde değişim; önceki 0 ise null (karşılaştırılamaz) */
export function pctChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Çubuğun kısa etiketi: gün "2 Ara", hafta "2 Ara" (haftanın pazartesi), ay "Ara" (yıl değişirse "Oca 27") */
export function bucketLabel(d: ISODate, bucket: TrendBucket, f: Format, withYear = false): string {
  if (bucket === 'month') {
    const m = f.monthShort(Number(d.slice(5, 7)));
    return withYear ? `${m} ${d.slice(2, 4)}` : m;
  }
  return f.shortDate(d);
}

/** Bütçeye etkisi: gelir ve iade +, harcama −, iç hareketler 0 */
export function signedAmount(r: Pick<TransactionListRow, 'kind' | 'amount_base'>): number {
  if (r.kind === 'income' || r.kind === 'refund') return r.amount_base;
  if (r.kind === 'expense') return -r.amount_base;
  return 0;
}

/** Günlere göre gruplar (liste zaten yeniden eskiye sıralı gelir) */
export function groupByDay<T extends Pick<TransactionListRow, 'occurred_on' | 'kind' | 'amount_base'>>(rows: T[]): { date: ISODate; rows: T[]; net: number }[] {
  const out: { date: ISODate; rows: T[]; net: number }[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.date === r.occurred_on) {
      last.rows.push(r);
      last.net += signedAmount(r);
    } else out.push({ date: r.occurred_on, rows: [r], net: signedAmount(r) });
  }
  return out.map((g) => ({ ...g, net: Math.round(g.net * 100) / 100 }));
}

/** Satırın başlığı: not, yoksa kategori, yoksa tür; transferde "A → B" */
export function transactionTitle(r: Pick<TransactionListRow, 'kind' | 'description' | 'category' | 'account' | 'counter_account'>, t: Translate): string {
  if ((r.kind === 'transfer' || r.kind === 'card_payment') && !r.description) {
    return `${r.account} → ${r.counter_account ?? ''}`.trim();
  }
  return r.description ?? r.category?.split(' › ').pop() ?? t(txnKindKey[r.kind]);
}

/** Başlığın altındaki satır: saat, tür, kategori, hesap ve istenirse giren kişi */
export function transactionNote(r: TransactionListRow, t: Translate, withMember: boolean): string {
  return [
    r.occurred_time,
    r.recurring_kind ? t(recurringKindKey[r.recurring_kind]) : r.kind === 'expense' || r.kind === 'income' ? null : t(txnKindKey[r.kind]),
    r.description && r.category ? r.category : null,
    // transferde açıklama yoksa "A → B" zaten başlıkta
    r.kind !== 'transfer' && r.kind !== 'card_payment' ? r.account : r.description && r.counter_account ? `${r.account} → ${r.counter_account}` : null,
    withMember ? r.created_by_name : null,
  ].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------- web: filtre ↔ adres çubuğu

/** Filtreyi URL parametrelerine yazar (yalnızca dolu alanlar) */
export function filterToQuery(f: TransactionFilter): Record<string, string> {
  const q: Record<string, string> = {};
  if (f.preset !== 'period') q.donem = f.preset;
  if (f.preset === 'custom') {
    if (f.from) q.bas = f.from;
    if (f.to) q.bit = f.to;
  }
  if (f.kinds.length) q.tur = f.kinds.join(',');
  if (f.accounts.length) q.hesap = f.accounts.join(',');
  if (f.categories.length) q.kat = f.categories.join(',');
  if (f.search.trim()) q.ara = f.search.trim();
  if (f.min.trim()) q.min = f.min.trim();
  if (f.max.trim()) q.max = f.max.trim();
  if (f.member) q.kisi = f.member;
  return q;
}

export function filterFromQuery(q: Record<string, string | string[] | undefined>): TransactionFilter {
  const one = (k: string) => {
    const v = q[k];
    return (Array.isArray(v) ? v[0] : v) ?? '';
  };
  const list = (k: string) => one(k).split(',').map((s) => s.trim()).filter(Boolean);
  const preset = periodPresets.includes(one('donem') as PeriodPreset) ? (one('donem') as PeriodPreset) : 'period';
  return {
    preset, from: one('bas'), to: one('bit'),
    kinds: list('tur').filter((k): k is TxnKind => txnKinds.includes(k as TxnKind)),
    accounts: list('hesap'), categories: list('kat'),
    search: one('ara'), min: one('min'), max: one('max'), member: one('kisi') || null,
  };
}

// ---------------------------------------------------------------- Pro: kayıtlı filtreler

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TableDb = Db & { from: (table: string) => any };

export interface SavedFilter { id: string; name: string; filter: TransactionFilter }

export const SAVED_FILTER_MAX = 20;
const savedFilterCodes: Record<string, Msg> = {
  pro_required: msg('transactions.savedFilters.proRequired'),
  saved_filter_limit: msg('transactions.savedFilters.limit', { max: SAVED_FILTER_MAX }),
};
const savedFilterError = (m: string) => new Error(m);
/** Filtre kaydedilemediyse kullanıcıya gösterilecek mesaj */
export const savedFilterErrorMessage = (e: unknown): Msg => savedFilterCodes[e instanceof Error ? e.message : String(e)] ?? entryErrorMessage(e);

/** Kullanıcının bu bütçedeki kayıtlı filtreleri (ada göre) */
export async function fetchSavedFilters(db: TableDb, budgetId: string): Promise<SavedFilter[]> {
  const { data, error } = await db.from('saved_filters').select('id, name, query').eq('budget_id', budgetId).order('name');
  if (error) throw new Error(error.message);
  return (data as { id: string; name: string; query: Record<string, string> }[])
    .map((r) => ({ id: r.id, name: r.name, filter: filterFromQuery(r.query ?? {}) }));
}

/** Aynı ad varsa üzerine yazar */
export async function saveTransactionFilter(db: Db, budgetId: string, name: string, f: TransactionFilter): Promise<string> {
  const { data, error } = await db.rpc('save_transaction_filter', { p_budget: budgetId, p_name: name.trim(), p_query: filterToQuery(f) });
  if (error) throw savedFilterError(error.message);
  return data as string;
}

export async function deleteSavedFilter(db: TableDb, id: string): Promise<void> {
  const { error } = await db.from('saved_filters').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Şu anki filtre kayıtlı olanlardan biriyle aynı mı (çip vurgusu için) */
export const sameFilter = (a: TransactionFilter, b: TransactionFilter) =>
  JSON.stringify(filterToQuery(a)) === JSON.stringify(filterToQuery(b));

// ---------------------------------------------------------------- Pro: CSV / Excel dışa aktarma

export const EXPORT_MAX = 10_000;

/** Filtreye uyan bütün işlemler (sayfa sayfa, en çok EXPORT_MAX) */
export async function fetchAllTransactions(
  db: Db, budgetId: string, f: TransactionFilter, periodStartDay: number, today: ISODate,
): Promise<TransactionListRow[]> {
  const out: TransactionListRow[] = [];
  const page = 1000;
  while (out.length < EXPORT_MAX) {
    const rows = await fetchTransactionList(db, budgetId, f, periodStartDay, today, out.length, page);
    out.push(...rows);
    if (rows.length < page) break;
  }
  return out.slice(0, EXPORT_MAX);
}

/** Metin alanı: ; " ve satır sonu varsa tırnakla; = + - @ ile başlıyorsa formül sanılmasın diye ' ekle */
function csvText(v: string | null | undefined, sep = ';'): string {
  let s = (v ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
  return s.includes('"') || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Excel'in dil ayarlarıyla doğrudan açılan CSV: UTF-8 BOM, CRLF. Virgüllü ondalık kullanan dillerde (Türkçe, Almanca…)
 * ; ayraç ve virgüllü ondalık, diğerlerinde , ayraç ve noktalı ondalık.
 * Tutar (TL) bütçeye etkisiyle işaretli: harcama −, gelir ve iade +; transfer ve kart ödemesi işaretsiz.
 */
export function transactionsCsv(rows: TransactionListRow[], i18n: Pick<I18n, 't' | 'f'>, opts: { withMember?: boolean } = {}): string {
  const { t, f } = i18n;
  const comma = f.decimal(1.5).includes(',');
  const sep = comma ? ';' : ',';
  const num = (n: number) => (comma ? n.toFixed(2).replace('.', ',') : n.toFixed(2));
  const text = (v: string | null | undefined) => csvText(v, sep);
  const head = [
    t('transactions.csv.date'), t('transactions.csv.time'), t('transactions.csv.type'), t('transactions.csv.description'), t('transactions.csv.category'),
    t('transactions.csv.account'), t('transactions.csv.counterAccount'), t('transactions.csv.amountBase'), t('transactions.csv.amount'), t('transactions.csv.currency'),
  ];
  if (opts.withMember) head.push(t('transactions.csv.enteredBy'));
  const lines = [head.map(text).join(sep)];
  for (const r of rows) {
    const tl = r.kind === 'expense' ? -r.amount_base : r.amount_base;
    const cells = [
      r.occurred_on, r.occurred_time ?? '', text(t(txnKindKey[r.kind])), text(r.description), text(r.category),
      text(r.account), text(r.counter_account), num(tl), num(r.amount), r.currency,
    ];
    if (opts.withMember) cells.push(text(r.created_by_name));
    lines.push(cells.join(sep));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/** savoop-transactions-2026-11-15_2026-12-14.csv; aralık yoksa "all" (sözcükler dile göre) */
export function exportFileName(from: ISODate | null, to: ISODate | null, t: Translate): string {
  const part = from || to ? `${from ?? t('transactions.csv.fileStart')}_${to ?? t('transactions.csv.fileToday')}` : t('transactions.csv.fileAll');
  return `savoop-${t('transactions.csv.fileName')}-${part}.csv`;
}
