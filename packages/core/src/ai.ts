/**
 * Pro: yapay zekâyla hızlı giriş ve otomatik kategori.
 * Model çağrısı sunucudaki ai-quick-entry fonksiyonunda; burada istemci tarafı:
 * çağrı, hata mesajları ve taslağı harcama formuna çevirme.
 */
import type { ISODate } from './dates.ts';
import { amountText, formatDateTR, type ExpenseForm } from './entries.ts';
import type { MessageKey } from './i18n/translate.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };

/** supabase.functions.invoke ile aynı imza (istemci bağımlılığı olmasın diye parametre) */
export type InvokeFn = (name: string, options: { body: Record<string, unknown> }) => Promise<{ data: unknown; error: unknown }>;

export interface QuickEntryDraft {
  kind: 'expense' | 'income';
  amount: number | null;
  account_id: string | null;
  category_id: string | null;
  occurred_on: ISODate;
  occurred_time: string | null;
  description: string | null;
  /** Model anlayamadıysa ya da başka bölüme yönlendirdiyse kısa açıklama */
  question: string | null;
  /** Bu ay kalan hızlı giriş hakkı */
  remaining: number;
}

export type QuickEntryErrorCode =
  | 'pro_required' | 'ai_quota_exceeded' | 'not_configured' | 'unauthorized' | 'refused' | 'busy' | 'network' | 'failed';

export class QuickEntryError extends Error {
  code: QuickEntryErrorCode;
  constructor(code: QuickEntryErrorCode) {
    super(code);
    this.code = code;
  }
}

export const quickEntryMessageKey: Record<QuickEntryErrorCode, MessageKey> = {
  pro_required: 'quickEntry.error.pro_required',
  ai_quota_exceeded: 'quickEntry.error.ai_quota_exceeded',
  not_configured: 'quickEntry.error.not_configured',
  unauthorized: 'quickEntry.error.unauthorized',
  refused: 'quickEntry.error.refused',
  busy: 'quickEntry.error.busy',
  network: 'quickEntry.error.network',
  failed: 'quickEntry.error.failed',
};

const known = new Set(Object.keys(quickEntryMessageKey));

/** Fonksiyon hatasından kodu çıkarır (supabase-js FunctionsHttpError yanıtı context'te taşır) */
async function errorCode(error: unknown): Promise<QuickEntryErrorCode> {
  const e = error as { name?: string; context?: { status?: number; json?: () => Promise<unknown> } };
  if (e?.name === 'FunctionsFetchError') return 'network';
  if (e?.context?.status === 404) return 'not_configured';
  try {
    const body = (await e?.context?.json?.()) as { error?: string } | undefined;
    if (body?.error && known.has(body.error)) return body.error as QuickEntryErrorCode;
  } catch {
    // gövde okunamadı
  }
  return 'failed';
}

export async function runQuickEntry(invoke: InvokeFn, budgetId: string, text: string, today: ISODate, now?: string | null): Promise<QuickEntryDraft> {
  const { data, error } = await invoke('ai-quick-entry', { body: { budget_id: budgetId, text: text.trim(), today, now: now ?? null } });
  if (error) throw new QuickEntryError(await errorCode(error));
  const d = data as QuickEntryDraft | null;
  if (!d || (d.kind !== 'expense' && d.kind !== 'income')) throw new QuickEntryError('failed');
  return d;
}

/** Taslak eksiksizse (tutar var, soru yok) formu doğrudan kaydetmeye hazır sayarız */
export const draftIsComplete = (d: QuickEntryDraft) => d.amount != null && !d.question;

/** Taslağı harcama / gelir formuna çevirir; boş alanlar formun varsayılanıyla kalır */
export function draftToExpenseForm(d: QuickEntryDraft): ExpenseForm {
  return {
    kind: d.kind,
    amount: amountText(d.amount),
    accountId: d.account_id,
    categoryId: d.category_id,
    occurredOn: formatDateTR(d.occurred_on),
    occurredTime: d.occurred_time ?? '',
    description: d.description ?? '',
  };
}

/** Geçmiş kayıtlara göre kategori önerisi (modelsiz, anında; yalnızca Pro'da dolu döner) */
export async function suggestCategory(db: Db, budgetId: string, text: string, kind: 'expense' | 'income' = 'expense'): Promise<string | null> {
  if (text.trim().length < 2) return null;
  const { data, error } = await db.rpc('suggest_category', { p_budget: budgetId, p_text: text.trim(), p_kind: kind });
  if (error) return null;
  return (data as string | null) ?? null;
}
