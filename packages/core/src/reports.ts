/**
 * İşlemler ekranı: bütün hesap hareketleri, filtreler ve filtreye göre özet.
 * Filtreleme ve toplamlar sunucuda (transaction_list / transaction_summary); burada filtre modeli,
 * hazır tarih aralıkları, URL'ye yazma ve günlere göre gruplama.
 */
import { addDays, budgetPeriod, type ISODate } from './dates.ts';
import { parseAmount, parseDateTR } from './entries.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };

export type TxnKind = 'expense' | 'income' | 'refund' | 'transfer' | 'card_payment';
export const txnKindLabel: Record<TxnKind, string> = {
  expense: 'Harcama', income: 'Gelir', refund: 'İade', transfer: 'Transfer', card_payment: 'Kart ödemesi',
};
export const txnKinds: TxnKind[] = ['expense', 'income', 'refund', 'transfer', 'card_payment'];

export type PeriodPreset = 'period' | 'prev_period' | 'month' | 'last30' | 'year' | 'all' | 'custom';
export const periodPresetLabel: Record<PeriodPreset, string> = {
  period: 'Bu dönem', prev_period: 'Geçen dönem', month: 'Bu ay', last30: 'Son 30 gün', year: 'Bu yıl', all: 'Tümü', custom: 'Özel',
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
}

export interface TransactionSummary {
  count: number;
  /** iadeler düşülmüş */
  expense: number;
  income: number;
  /** transfer ve kart ödemeleri (iç hareket; gider / gelire katılmaz) */
  transfers: number;
  byCategory: { categoryId: string | null; name: string; amount: number }[];
}

export const TRANSACTION_PAGE = 50;

export async function fetchTransactionList(
  db: Db, budgetId: string, f: TransactionFilter, periodStartDay: number, today: ISODate, offset = 0, limit = TRANSACTION_PAGE,
): Promise<TransactionListRow[]> {
  const { data, error } = await db.rpc('transaction_list', { ...rpcArgs(budgetId, f, periodStartDay, today), p_limit: limit, p_offset: offset });
  if (error) throw new Error(error.message);
  return (data as TransactionListRow[]).map((r) => ({
    ...r, amount: Number(r.amount), amount_base: Number(r.amount_base),
    counter_amount: r.counter_amount == null ? null : Number(r.counter_amount),
    occurred_time: r.occurred_time ? r.occurred_time.slice(0, 5) : null,
  }));
}

export async function fetchTransactionSummary(
  db: Db, budgetId: string, f: TransactionFilter, periodStartDay: number, today: ISODate,
): Promise<TransactionSummary> {
  const { data, error } = await db.rpc('transaction_summary', rpcArgs(budgetId, f, periodStartDay, today));
  if (error) throw new Error(error.message);
  const d = (data ?? {}) as { count?: number; expense?: number; income?: number; transfers?: number; by_category?: { category_id: string | null; name: string; amount: number }[] };
  return {
    count: Number(d.count ?? 0), expense: Number(d.expense ?? 0), income: Number(d.income ?? 0), transfers: Number(d.transfers ?? 0),
    byCategory: (d.by_category ?? []).map((c) => ({ categoryId: c.category_id, name: c.name, amount: Number(c.amount) })),
  };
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
export function transactionTitle(r: Pick<TransactionListRow, 'kind' | 'description' | 'category' | 'account' | 'counter_account'>): string {
  if ((r.kind === 'transfer' || r.kind === 'card_payment') && !r.description) {
    return `${r.account} → ${r.counter_account ?? ''}`.trim();
  }
  return r.description ?? r.category?.split(' › ').pop() ?? txnKindLabel[r.kind];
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
