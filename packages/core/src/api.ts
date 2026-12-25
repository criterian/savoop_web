/**
 * Mobil ve web'in ortak veri erişimi. Supabase istemcisi parametre olarak verilir,
 * böylece bu paket supabase-js'e bağımlı olmaz.
 */
import { addDays, type ISODate } from './dates.ts';
import { isLocale, type Locale } from './i18n/locales.ts';
import { isNumberFormat, type NumberFormatId } from './i18n/format.ts';
import type { MessageKey, Translate } from './i18n/translate.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };

export interface Budget {
  id: string;
  name: string;
  period_start_day: number;
  country: string;
  base_currency: string;
  min_payment_rate: number | null;
}

export interface ProjectionRow {
  period_start: ISODate;
  period_end: ISODate;
  income: number;
  fixed: number;
  variable: number;
  installments: number;
  /** kart ekstreleri (harcamalar ve elle girilen borç; taksit ve faturalar hariç), son ödeme gününe göre */
  card_debt: number;
  estimated_spending: number;
  /** beklenen tek seferlik gelir/gider dahil */
  net: number;
  planned_income: number;
  planned_expense: number;
  /** "belki" işaretli kalemlerin net etkisi; net'e dahil değil */
  possible_net: number;
}

export interface UpcomingRow {
  due_date: ISODate;
  kind: 'card_due' | 'card_statement' | 'fixed_expense' | 'variable_expense' | 'debt_in' | 'debt_out' | 'planned' | 'deposit_due' | 'overdraft_due';
  title: string;
  account_name: string | null;
  amount: number | null;
  original_due_date: ISODate | null;
  is_estimate: boolean;
}

export interface CardSummary {
  id: string;
  name: string;
  last4: string | null;
  credit_limit: number | null;
  /** aynı değeri taşıyan kartlar tek limiti kullanır; null: kendi limiti */
  limit_group: string | null;
  due_day: number;
  statement_day: number | null;
  /** Kart bazında asgari ödeme oranı (boşsa bütçe/ülke oranı) */
  min_payment_rate: number | null;
  /** seçilen banka; null: addan tahmin */
  bank_code?: string | null;
  /** toplamlara ve raporlara girmez */
  exclude_from_stats?: boolean;
  /** elle verilen sıra; null: hiç sıralanmadı */
  display_order?: number | null;
}

export interface CategoryEstimate {
  id: string;
  name: string;
  estimate: number;
  spent: number;
}

async function unwrap<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

const num = (v: unknown) => (v == null ? 0 : Number(v));

/** Seçili bütçe (preferredId üyesi olunan bir bütçeyse), yoksa ilk bütçe; hiç yoksa null */
export async function fetchBudget(db: Db, preferredId?: string | null): Promise<Budget | null> {
  const rows = await unwrap<Budget[]>(
    db.from('budgets')
      .select('id, name, period_start_day, country, base_currency, min_payment_rate')
      .is('deleted_at', null)
      .order('created_at'),
  );
  const b = rows.find((r) => r.id === preferredId) ?? rows[0];
  return b ? { ...b, min_payment_rate: b.min_payment_rate == null ? null : Number(b.min_payment_rate) } : null;
}

/** Yeni bütçenin varsayılan kategorileri, kullanıcının dilinde */
export function defaultCategoryNames(t: Translate): { expense: string[]; income: string[] } {
  return {
    expense: [
      t('categories.default.groceries'), t('categories.default.dining'), t('categories.default.transport'),
      t('categories.default.bills'), t('categories.default.health'), t('categories.default.clothing'),
      t('categories.default.entertainment'), t('categories.default.other'),
    ],
    income: [t('categories.default.salary'), t('categories.default.otherIncome')],
  };
}

/** Bütçe oluşturur; t verilirse varsayılan kategoriler o dilde açılır */
export async function createBudget(db: Db, name: string, periodStartDay: number, t?: Translate, country = 'TR'): Promise<string> {
  const cats = t ? defaultCategoryNames(t) : null;
  return unwrap<string>(db.rpc('create_budget', {
    p_name: name, p_period_start_day: periodStartDay, p_country: country,
    ...(cats ? { p_expense_categories: cats.expense, p_income_categories: cats.income } : {}),
  }));
}

/** Hesapta kayıtlı dil (null: cihazın dili) */
export async function fetchAccountLanguage(db: Db, userId: string): Promise<Locale | null> {
  const { data } = await db.from('profiles').select('language').eq('id', userId).maybeSingle();
  return isLocale(data?.language) ? data.language : null;
}

/** Dil seçimini hesaba yazar (null: cihazın dili) */
export async function saveAccountLanguage(db: Db, userId: string, lang: Locale | null): Promise<void> {
  await db.from('profiles').update({ language: lang }).eq('id', userId);
}

/** Hesapta kayıtlı sayı yazımı ('auto': dilin yazımı) */
export async function fetchAccountNumberFormat(db: Db, userId: string): Promise<NumberFormatId> {
  const { data } = await db.from('profiles').select('number_format').eq('id', userId).maybeSingle();
  return isNumberFormat(data?.number_format) ? data.number_format : 'auto';
}

/** Sayı yazımı seçimini hesaba yazar */
export async function saveAccountNumberFormat(db: Db, userId: string, format: NumberFormatId): Promise<void> {
  await db.from('profiles').update({ number_format: format === 'auto' ? null : format }).eq('id', userId);
}

/** Projeksiyon döneminin bir kalemi (budget_projection_items). Bir dönemin kalemleri o dönemin sütunlarına eşittir. */
export type ProjectionPart =
  | 'income' | 'fixed' | 'variable' | 'installments' | 'card_debt' | 'estimated_spending'
  | 'planned_income' | 'planned_expense' | 'possible';
export interface ProjectionItem {
  period_start: ISODate;
  part: ProjectionPart;
  title: string;
  /** türe göre ek bilgi: card, seq, count, statementDate, manual, overdue, estimate, spent, oneOff, done, income … */
  detail: Record<string, string | number | boolean | null>;
  due_date: ISODate | null;
  amount: number;
}

export async function fetchProjectionItems(db: Db, budgetId: string, periods: number, today: ISODate): Promise<ProjectionItem[]> {
  const rows = await unwrap<ProjectionItem[]>(
    db.rpc('budget_projection_items', { p_budget: budgetId, p_periods: periods, p_today: today }),
  );
  return (rows ?? []).map((r) => ({ ...r, amount: num(r.amount), detail: r.detail ?? {} }));
}

/** Kalemin alt satırı (kart, taksit sırası, kesim tarihi …); tarih biçimi çağıranın */
export function projectionItemNote(i: ProjectionItem, t: Translate, date: (d: ISODate) => string, money: (n: number) => string): string {
  const d = i.detail;
  const parts: string[] = [];
  switch (i.part) {
    case 'installments':
      parts.push(t('projection.detail.installment', { card: String(d.card ?? ''), seq: Number(d.seq ?? 0), count: Number(d.count ?? 0) }));
      break;
    case 'card_debt':
      if (d.statementDate) parts.push(t('projection.detail.statement', { date: date(String(d.statementDate) as ISODate) }));
      if (d.manual) parts.push(t('projection.detail.manual'));
      if (d.overdue) parts.push(t('projection.detail.overdue'));
      if (Number(d.paid ?? 0) > 0) {
        parts.push(Number(d.paid) >= i.amount ? t('projection.detail.paid') : t('projection.detail.paidPart', { amount: money(Number(d.paid)) }));
      }
      break;
    case 'estimated_spending':
      parts.push(t('projection.detail.estimate', { estimate: money(Number(d.estimate ?? 0)), spent: money(Number(d.spent ?? 0)) }));
      break;
    default:
      if (d.card) parts.push(t('projection.detail.viaCard', { card: String(d.card) }));
      if (d.estimated) parts.push(t('projection.detail.estimatedAmount'));
      if (d.oneOff) parts.push(t('projection.detail.oneOff'));
      if (d.done) parts.push(t('projection.detail.done'));
      if (d.paid) parts.push(t(i.part === 'income' ? 'projection.detail.received' : 'projection.detail.paid'));
  }
  return parts.join(' · ');
}

/** Dönemin toplam ödeme yükü (gelir hariç tüm çıkışlar) */
export const projectionLoad = (r: ProjectionRow) =>
  r.fixed + r.variable + r.installments + r.card_debt + r.estimated_spending + r.planned_expense;

/** Yük dökümünün satırları; ekranda bu sırayla gösterilir */
export type LoadLineKey =
  | 'loans' | 'subscriptions' | 'fixed' | 'bills' | 'installments' | 'cardDebt' | 'estimate' | 'planned';
export const loadLineLabels = {
  loans: 'nav.loans',
  subscriptions: 'recurring.group.subscription',
  fixed: 'recurring.group.fixed',
  bills: 'overview.seg.bills',
  installments: 'nav.installments',
  cardDebt: 'overview.seg.cardDebt',
  estimate: 'overview.seg.estimate',
  planned: 'overview.seg.planned',
} as const satisfies Record<LoadLineKey, MessageKey>;
/** Tutarı 0 olsa da gösterilenler: kullanıcı eksik kaydı buradan fark eder */
const alwaysShown: LoadLineKey[] = ['loans', 'subscriptions', 'bills', 'installments', 'cardDebt'];

function loadParts(r: ProjectionRow, items: ProjectionItem[]): Record<LoadLineKey, number> {
  const group = (g: string) => items
    .filter((i) => i.period_start === r.period_start && i.part === 'fixed' && i.detail.group === g)
    .reduce((n, i) => n + i.amount, 0);
  const loans = group('loan');
  const subscriptions = group('subscription');
  return {
    loans, subscriptions,
    fixed: Math.round((r.fixed - loans - subscriptions) * 100) / 100,
    bills: r.variable, installments: r.installments, cardDebt: r.card_debt,
    estimate: r.estimated_spending, planned: r.planned_expense,
  };
}

/**
 * Verilen dönemlerin yük dökümü: satır başına dönem tutarları; her sütunun toplamı projectionLoad'a eşittir.
 * Kredi ve abonelik, kalemlerin detail.group bilgisinden ayrılır; sunucu bunu göndermiyorsa ikisi de sabit giderde kalır.
 */
export function loadBreakdown(rows: ProjectionRow[], items: ProjectionItem[] | null): { key: LoadLineKey; amounts: number[] }[] {
  const grouped = (items ?? []).some((i) => i.detail.group !== undefined);
  const parts = rows.map((r) => loadParts(r, items ?? []));
  return (Object.keys(loadLineLabels) as LoadLineKey[])
    .map((key) => ({ key, amounts: parts.map((p) => p[key]) }))
    .filter(({ key, amounts }) => amounts.some((a) => a !== 0)
      || (alwaysShown.includes(key) && (grouped || (key !== 'loans' && key !== 'subscriptions'))));
}

export async function fetchProjection(db: Db, budgetId: string, periods: number, today: ISODate): Promise<ProjectionRow[]> {
  const rows = await unwrap<ProjectionRow[]>(
    db.rpc('budget_projection', { p_budget: budgetId, p_periods: periods, p_today: today }),
  );
  return rows.map((r) => ({
    ...r,
    income: num(r.income), fixed: num(r.fixed), variable: num(r.variable),
    installments: num(r.installments), card_debt: num(r.card_debt), estimated_spending: num(r.estimated_spending), net: num(r.net),
    planned_income: num(r.planned_income), planned_expense: num(r.planned_expense), possible_net: num(r.possible_net),
  }));
}

/**
 * Yaklaşan ödeme başlığı: kartta "son ödeme" / "hesap kesim", vadelide "vade sonu", kişisel borçta "borç" / "alacak" eki.
 * Eski sunucu sürümü kişisel borçta eki Türkçe ekler ("Ali · borç (USD)"); ek ayıklanıp dile göre yeniden yazılır.
 */
export function upcomingTitle(u: Pick<UpcomingRow, 'kind' | 'title'>, t: Translate): string {
  switch (u.kind) {
    case 'card_due':
      return t('upcoming.cardDue', { title: u.title });
    case 'card_statement':
      return t('upcoming.cardStatement', { title: u.title });
    case 'deposit_due':
      return t('upcoming.depositDue', { title: u.title });
    case 'overdraft_due':
      return t('upcoming.overdraftDue', { title: u.title });
    case 'debt_out':
    case 'debt_in': {
      const m = /^(.*) · (?:borç|alacak)( \([A-Z]{3}\))?$/.exec(u.title);
      const title = m ? `${m[1]}${m[2] ?? ''}` : u.title;
      return t(u.kind === 'debt_out' ? 'upcoming.debtOut' : 'upcoming.debtIn', { title });
    }
    default:
      return u.title;
  }
}

export async function fetchUpcoming(db: Db, budgetId: string, from: ISODate, days = 30): Promise<UpcomingRow[]> {
  const rows = await unwrap<UpcomingRow[]>(db.rpc('upcoming_payments', { p_budget: budgetId, p_from: from, p_days: days }));
  return rows.map((r) => ({ ...r, amount: r.amount == null ? null : Number(r.amount) }));
}

export async function fetchCards(db: Db, budgetId: string): Promise<CardSummary[]> {
  const rows = await unwrap<
    { id: string; name: string; bank_code?: string | null; exclude_from_stats: boolean; display_order: number | null; sort_order: number; credit_cards: { last4: string | null; credit_limit: number | null; limit_group: string | null; due_day: number; statement_day: number | null; min_payment_rate: number | null } | null }[]
  >(
    db.from('accounts')
      .select('id, name, bank_code, exclude_from_stats, display_order, sort_order, credit_cards(last4, credit_limit, limit_group, due_day, statement_day, min_payment_rate)')
      .eq('budget_id', budgetId)
      .eq('kind', 'credit_card')
      .eq('is_archived', false)
      .is('deleted_at', null)
      .order('sort_order'),
  );
  // sunucudaki account_overview ile aynı kural: elle verilen sıra, yoksa eklenme sırası
  const place = (r: (typeof rows)[number]) => r.display_order ?? r.sort_order;
  return rows.sort((a, b) => place(a) - place(b)).map((r) => ({
    id: r.id, name: r.name, last4: r.credit_cards?.last4 ?? null,
    credit_limit: r.credit_cards?.credit_limit == null ? null : Number(r.credit_cards.credit_limit),
    limit_group: r.credit_cards?.limit_group ?? null,
    due_day: r.credit_cards?.due_day ?? 0,
    statement_day: r.credit_cards?.statement_day ?? null,
    min_payment_rate: r.credit_cards?.min_payment_rate == null ? null : Number(r.credit_cards.min_payment_rate),
    bank_code: r.bank_code ?? null,
    exclude_from_stats: r.exclude_from_stats ?? false,
    display_order: r.display_order ?? null,
  }));
}

/** Gider kategorileri: tahmin (elle ya da son 3 dönem) ve dönem içinde harcanan */
export async function fetchCategoryEstimates(db: Db, budgetId: string, periodStart: ISODate, periodEnd: ISODate): Promise<CategoryEstimate[]> {
  // Tahmin üst kategori düzeyinde; alt kategori harcamaları üst kategoriye toplanır
  const all = await unwrap<{ id: string; name: string; parent_id: string | null; include_in_estimate: boolean }[]>(
    db.from('categories').select('id, name, parent_id, include_in_estimate').eq('budget_id', budgetId).eq('kind', 'expense')
      .is('deleted_at', null).order('sort_order'),
  );
  const cats = all.filter((c) => !c.parent_id && c.include_in_estimate);
  const parentOf = new Map(all.map((c) => [c.id, c.parent_id ?? c.id]));
  const tx = await unwrap<{ category_id: string; kind: string; amount_base: number; accounts: { exclude_from_stats: boolean } | null }[]>(
    db.from('transactions').select('category_id, kind, amount_base, accounts!transactions_account_id_fkey(exclude_from_stats)').eq('budget_id', budgetId)
      .in('kind', ['expense', 'refund']).is('occurrence_id', null).is('deleted_at', null)
      .gte('occurred_on', periodStart).lte('occurred_on', periodEnd),
  );
  const spent = new Map<string, number>();
  for (const t of tx) {
    if (t.accounts?.exclude_from_stats) continue;
    const key = parentOf.get(t.category_id) ?? t.category_id;
    spent.set(key, (spent.get(key) ?? 0) + (t.kind === 'refund' ? -1 : 1) * Number(t.amount_base));
  }
  const estimates = await Promise.all(
    cats.map((c) => unwrap<number>(db.rpc('category_estimate', { p_budget: budgetId, p_category: c.id, p_period_start: periodStart }))),
  );
  return cats.map((c, i) => ({ id: c.id, name: c.name, estimate: num(estimates[i]), spent: spent.get(c.id) ?? 0 }));
}

export async function fetchCountryMinRate(db: Db, country: string): Promise<number | null> {
  const rows = await unwrap<{ min_payment_rate: number }[]>(
    db.from('country_settings').select('min_payment_rate').eq('country', country),
  );
  return rows[0] ? Number(rows[0].min_payment_rate) : null;
}

/** null: ülke varsayılanına dön */
export async function updateBudgetMinRate(db: Db, budgetId: string, rate: number | null): Promise<void> {
  await unwrap(db.from('budgets').update({ min_payment_rate: rate }).eq('id', budgetId));
}

export const upcomingWindowEnd = (from: ISODate, days = 30) => addDays(from, days);

/**
 * E-postaların (onay, şifre sıfırlama) dili: Auth şablonları user_metadata.language alanını okur.
 * Uygulamanın o anki dili farklıysa güncellenir (updateUser meta veriyi birleştirir, diğer alanlar kalır).
 */
export async function syncEmailLanguage(
  auth: { updateUser: (attrs: { data: Record<string, unknown> }) => Promise<unknown> },
  user: { user_metadata?: Record<string, unknown> } | null | undefined,
  lang: Locale,
): Promise<void> {
  if (!user || user.user_metadata?.language === lang) return;
  await auth.updateUser({ data: { language: lang } });
}
