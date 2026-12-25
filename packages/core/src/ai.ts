/**
 * Pro: yapay zekâyla hızlı giriş ve otomatik kategori.
 * Model çağrısı sunucudaki ai-quick-entry fonksiyonunda; burada istemci tarafı:
 * çağrı, hata mesajları ve taslağı harcama formuna çevirme.
 */
import type { ISODate } from './dates.ts';
import { amountText, formatDateTR, type ExpenseForm } from './entries.ts';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey, Translate } from './i18n/translate.ts';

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
  /** Model anlayamadıysa kısa soru / uyarı (kullanıcının dilinde) */
  question: string | null;
  /** Metin hızlı girişle kaydedilmeyen bir işlemse, uygulamanın hangi bölümünde yapılacağı */
  redirect?: QuickEntryRedirect | null;
  /** Bu ay kalan hızlı giriş hakkı */
  remaining: number;
}

export type QuickEntryRedirect = 'refund' | 'transfer' | 'installment' | 'debt';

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

/** lang: uygulamanın dili; model soruları bu dilde yazar (metin herhangi bir dilde olabilir) */
export async function runQuickEntry(
  invoke: InvokeFn, budgetId: string, text: string, today: ISODate, now?: string | null, lang?: Locale,
): Promise<QuickEntryDraft> {
  const { data, error } = await invoke('ai-quick-entry', {
    body: { budget_id: budgetId, text: text.trim(), today, now: now ?? null, lang: lang ?? null },
  });
  if (error) throw new QuickEntryError(await errorCode(error));
  const d = data as QuickEntryDraft | null;
  if (!d || (d.kind !== 'expense' && d.kind !== 'income')) throw new QuickEntryError('failed');
  return d;
}

/** Taslağın kullanıcıya gösterilecek notu: başka bölüme yönlendirme ya da modelin sorusu */
export function draftNotice(d: QuickEntryDraft, t: Translate): string | null {
  switch (d.redirect) {
    case 'refund': return t('quickEntry.redirect.refund', { action: t('spending.refund') });
    case 'transfer': return t('quickEntry.redirect.section', { section: t('quickAdd.transfer'), menu: t('quickAdd.open') });
    case 'installment': return t('quickEntry.redirect.section', { section: t('quickAdd.installment'), menu: t('quickAdd.open') });
    case 'debt': return t('quickEntry.redirect.section', { section: t('quickAdd.debt'), menu: t('quickAdd.open') });
    default: return d.question;
  }
}

/** Taslak eksiksizse (tutar var, soru yok) formu doğrudan kaydetmeye hazır sayarız */
export const draftIsComplete = (d: QuickEntryDraft) => d.amount != null && !d.question && !d.redirect;

/** Taslağı harcama / gelir formuna çevirir; bugünkü kayıtta saat söylenmediyse şimdiki saat yazılır */
export function draftToExpenseForm(d: QuickEntryDraft, now: { today: ISODate; time: string }): ExpenseForm {
  return {
    kind: d.kind,
    amount: amountText(d.amount),
    accountId: d.account_id,
    categoryId: d.category_id,
    occurredOn: formatDateTR(d.occurred_on),
    occurredTime: d.occurred_time ?? (d.occurred_on === now.today ? now.time : ''),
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
