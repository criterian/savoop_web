/**
 * Birikim ve varlıklar: vadeli hesaplar, döviz / altın / yatırım, birikim hedefleri, net varlık.
 */
import type { ISODate } from './dates.ts';
import { BASE_CURRENCY } from './format.ts';
import { formatDateTR, parseAmount, parseDateTR, parsePercent, type FieldErrors } from './entries.ts';
import { fetchLoans, loanSummary, type LoanRow } from './loans.ts';
import { entryErrorMessage } from './entries.ts';
import { getInputLocale, inputNumber, parseLocaleNumber, type Format } from './i18n/format.ts';
import { msg, type MessageKey, type Msg, type Translate } from './i18n/translate.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };
const num = (v: unknown) => (v == null ? 0 : Number(v));
const round2 = (x: number) => Math.round(x * 100) / 100;

/** "12,5", "0,00125", "1.250,75" → sayı (6 ondalığa kadar); geçersizse null */
export function parseDecimal(raw: string): number | null {
  return parseLocaleNumber(raw, getInputLocale(), 6);
}

/** Sayıyı Türkçe ondalıkla forma geri yazar (1250.5 → "1250,5") */
const decimalText = (n: number) => inputNumber(n);
const percentText = (r: number | null) => (r == null ? '' : decimalText(Math.round(r * 1e6) / 1e4));

// ---------------------------------------------------------------- vadeli hesap

/** Basit faizle vade sonu net faiz (gün / 365, stopaj düşülmüş); SQL'deki deposit_interest ile aynı */
export function depositInterest(balance: number, annualRate: number, start: ISODate, end: ISODate, withholding = 0): number {
  const days = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
  if (days <= 0 || balance <= 0 || annualRate <= 0) return 0;
  return round2(balance * annualRate * (days / 365) * (1 - withholding));
}

export interface DepositRow {
  id: string;
  name: string;
  balance: number;
  deposit_rate: number;
  deposit_start: ISODate;
  deposit_end: ISODate;
  withholding_rate: number;
  expected_interest: number;
  accrued_interest: number;
  days_left: number;
  currency: string;
  /** TL karşılığı (kur yoksa null) */
  balance_base: number | null;
}

export async function fetchDeposits(db: Db, budgetId: string, today: ISODate): Promise<DepositRow[]> {
  const { data, error } = await db.rpc('deposit_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as DepositRow[]).map((d) => ({
    ...d, balance: num(d.balance), deposit_rate: num(d.deposit_rate), withholding_rate: num(d.withholding_rate),
    expected_interest: num(d.expected_interest), accrued_interest: num(d.accrued_interest), days_left: num(d.days_left),
    balance_base: d.balance_base == null ? null : Number(d.balance_base),
  }));
}

export interface DepositForm {
  name: string;
  amount: string;
  rate: string;        // yıllık brüt %, ör. 45
  start: string;       // GG.AA.YYYY
  end: string;
  withholding: string; // stopaj %, ör. 15
  fromAccountId: string | null; // null: tutar açılış bakiyesi olur
  currency: string;              // yalnızca açılışta seçilir
}

export const emptyDepositForm = (today: ISODate): DepositForm => ({
  name: '', amount: '', rate: '', start: formatDateTR(today), end: '', withholding: '', fromAccountId: null, currency: BASE_CURRENCY,
});

export const depositFormFrom = (d: DepositRow): DepositForm => ({
  name: d.name, amount: decimalText(d.balance), rate: percentText(d.deposit_rate), start: formatDateTR(d.deposit_start),
  end: formatDateTR(d.deposit_end), withholding: percentText(d.withholding_rate), fromAccountId: null, currency: d.currency,
});

export interface DepositInput {
  name: string;
  amount: number;
  rate: number;
  start: ISODate;
  end: ISODate;
  withholding: number;
  fromAccountId: string | null;
  currency: string;
}

/** defaultName: ad boşsa kullanılan, ör. t('wealth.depositDefaultName') */
export function validateDeposit(f: DepositForm, editing = false, defaultName = 'Term deposit'): Result<DepositInput, keyof DepositForm> {
  const errors: FieldErrors<keyof DepositForm> = {};
  const name = f.name.trim() || defaultName;
  const amount = parseAmount(f.amount);
  if (!editing && (amount == null || amount <= 0)) errors.amount = msg('validation.depositAmount');
  const rate = parsePercent(f.rate);
  if (rate == null || Number.isNaN(rate) || rate <= 0) errors.rate = msg('validation.annualRate');
  const start = parseDateTR(f.start);
  if (!start) errors.start = msg('validation.startDate');
  const end = parseDateTR(f.end);
  if (!end) errors.end = msg('validation.maturityDate');
  else if (start && end <= start) errors.end = msg('validation.maturityAfterStart');
  const w = f.withholding.trim() ? parsePercent(f.withholding) : 0;
  if (w == null || Number.isNaN(w)) errors.withholding = msg('validation.withholding');
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, amount: amount ?? 0, rate: rate!, start: start!, end: end!, withholding: w!, fromAccountId: f.fromAccountId, currency: f.currency || BASE_CURRENCY } };
}

export async function addDeposit(db: Db, budgetId: string, d: DepositInput): Promise<string> {
  const { data, error } = await db.rpc('add_deposit', {
    p_budget: budgetId, p_name: d.name, p_amount: d.amount, p_rate: d.rate, p_start: d.start, p_end: d.end,
    p_withholding: d.withholding, p_from_account: d.fromAccountId, p_currency: d.currency,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function updateDeposit(db: Db, id: string, d: DepositInput): Promise<void> {
  const { error } = await db.rpc('update_deposit', {
    p_account: id, p_name: d.name, p_rate: d.rate, p_start: d.start, p_end: d.end, p_withholding: d.withholding,
  });
  if (error) throw new Error(error.message);
}

/** Vade sonu: faiz işlenir; renewUntil verilirse yenilenir, toAccountId verilirse kapanıp aktarılır */
export async function matureDeposit(
  db: Db, id: string, o: { interest: number; on: ISODate; renewUntil?: ISODate | null; newRate?: number | null; toAccountId?: string | null },
): Promise<void> {
  const { error } = await db.rpc('mature_deposit', {
    p_account: id, p_interest: o.interest, p_on: o.on, p_renew_until: o.renewUntil ?? null,
    p_new_rate: o.newRate ?? null, p_to_account: o.toAccountId ?? null,
  });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- döviz / altın / yatırım

export type HoldingKind = 'fx' | 'gold' | 'stock' | 'fund' | 'crypto' | 'other';
export const holdingKinds: HoldingKind[] = ['fx', 'gold', 'stock', 'fund', 'crypto', 'other'];
export const holdingKindKey: Record<HoldingKind, MessageKey> = {
  fx: 'holdings.kind.fx', gold: 'holdings.kind.gold', stock: 'holdings.kind.stock', fund: 'holdings.kind.fund', crypto: 'holdings.kind.crypto', other: 'holdings.kind.other',
};
/** Türe göre önerilen ad ve birim (anahtar) */
export const holdingDefaults: Record<HoldingKind, { name: MessageKey | null; unit: MessageKey }> = {
  fx: { name: 'holdings.default.usd', unit: 'holdings.unit.usd' },
  gold: { name: 'holdings.default.gramGold', unit: 'holdings.unit.gram' },
  stock: { name: null, unit: 'holdings.unit.lot' },
  fund: { name: null, unit: 'holdings.unit.share' },
  crypto: { name: null, unit: 'holdings.unit.piece' },
  other: { name: null, unit: 'holdings.unit.piece' },
};

export interface HoldingRow {
  id: string;
  kind: HoldingKind;
  name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  price_on: ISODate;
  cost_total: number | null;
  note: string | null;
  /** bağlı olduğu kur (null: fiyat elle girilir) */
  price_code: string | null;
}

/** Otomatik çekilen kur: döviz TCMB'den, altın piyasa fiyatlarından */
export interface MarketRate {
  code: string;
  name: string;
  kind: 'fx' | 'gold';
  unit: string;
  price: number;
  source: string;
  rate_date: ISODate;
  fetched_at: string;
}

/** Sık kullanılanlar önce */
const rateOrder = ['USD', 'EUR', 'GBP', 'CHF', 'GRAM', 'CEYREK', 'YARIM', 'TAM', 'CUMHURIYET', 'AYAR22', 'HAS', 'ATA', 'RESAT', 'GUMUS', 'ONS'];

export async function fetchMarketRates(db: Db): Promise<MarketRate[]> {
  const { data, error } = await db.from('market_rates').select('*');
  if (error) throw new Error(error.message);
  const rank = (c: string) => (rateOrder.includes(c) ? rateOrder.indexOf(c) : 100);
  return (data as MarketRate[])
    .map((r) => ({ ...r, price: num(r.price) }))
    .sort((a, b) => rank(a.code) - rank(b.code) || a.name.localeCompare(b.name, 'tr'));
}

export const holdingValue = (h: Pick<HoldingRow, 'quantity' | 'unit_price'>) => round2(h.quantity * h.unit_price);
/** Maliyete göre kâr/zarar; maliyet girilmemişse null */
export const holdingGain = (h: HoldingRow) => (h.cost_total == null ? null : round2(holdingValue(h) - h.cost_total));

export async function fetchHoldings(db: Db, budgetId: string): Promise<HoldingRow[]> {
  const { data, error } = await db.from('holdings').select('*').eq('budget_id', budgetId).order('kind').order('name');
  if (error) throw new Error(error.message);
  return (data as HoldingRow[]).map((h) => ({
    ...h, quantity: num(h.quantity), unit_price: num(h.unit_price), cost_total: h.cost_total == null ? null : num(h.cost_total),
    price_code: h.price_code ?? null,
  }));
}

export interface HoldingForm {
  kind: HoldingKind;
  name: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  costTotal: string;
  note: string;
  /** seçilen otomatik kur (null: elle fiyat) */
  priceCode: string | null;
}

export const emptyHoldingForm = (t: Translate, kind: HoldingKind = 'fx'): HoldingForm => ({
  kind, name: holdingDefaults[kind].name ? t(holdingDefaults[kind].name!) : '', unit: t(holdingDefaults[kind].unit), quantity: '', unitPrice: '', costTotal: '', note: '',
  priceCode: kind === 'fx' ? 'USD' : kind === 'gold' ? 'GRAM' : null,
});

/** Kur seçilince ad, birim ve fiyat kurdan dolar */
export const applyRate = (f: HoldingForm, r: MarketRate | null, i18n: { t: Translate; f: Format }): HoldingForm =>
  r ? { ...f, priceCode: r.code, name: rateName(r, i18n), unit: rateUnit(r.unit, i18n.t), unitPrice: decimalText(r.price) } : { ...f, priceCode: null };

/** Kur tablosundaki birim (gram, adet, USD…) kullanıcının dilinde */
export const rateUnit = (unit: string, t: Translate) =>
  unit === 'gram' ? t('holdings.unit.gram') : unit === 'adet' ? t('holdings.unit.piece') : unit;

export const holdingFormFrom = (h: HoldingRow): HoldingForm => ({
  kind: h.kind, name: h.name, unit: h.unit, quantity: decimalText(h.quantity), unitPrice: decimalText(h.unit_price),
  costTotal: h.cost_total == null ? '' : decimalText(h.cost_total), note: h.note ?? '', priceCode: h.price_code,
});

export interface HoldingInput {
  kind: HoldingKind;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  costTotal: number | null;
  note: string | null;
  priceCode: string | null;
}

export function validateHolding(f: HoldingForm): Result<HoldingInput, keyof HoldingForm> {
  const errors: FieldErrors<keyof HoldingForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = msg('validation.holdingName');
  const quantity = parseDecimal(f.quantity);
  if (quantity == null) errors.quantity = msg('validation.quantity');
  const unitPrice = f.priceCode ? (parseDecimal(f.unitPrice) ?? 0) : parseDecimal(f.unitPrice);
  if (unitPrice == null) errors.unitPrice = msg('validation.unitPrice');
  let costTotal: number | null = null;
  if (f.costTotal.trim()) {
    costTotal = parseAmount(f.costTotal);
    if (costTotal == null) errors.costTotal = msg('validation.costTotal');
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { kind: f.kind, name, unit: f.unit.trim() || 'adet', quantity: quantity!, unitPrice: unitPrice!, costTotal, note: f.note.trim() || null, priceCode: f.priceCode },
  };
}

export async function saveHolding(db: Db, budgetId: string, h: HoldingInput, id?: string | null, priceOn?: ISODate): Promise<string> {
  const { data, error } = await db.rpc('save_holding', {
    p_budget: budgetId, p_kind: h.kind, p_name: h.name, p_unit: h.unit, p_quantity: h.quantity, p_unit_price: h.unitPrice,
    ...(priceOn ? { p_price_on: priceOn } : {}), p_cost_total: h.costTotal, p_note: h.note, p_holding: id ?? null, p_price_code: h.priceCode,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

/** Fiyatı elle günceller (otomatik güncelleme kapanır); döviz ve altında aynı birimdeki elle fiyatlı kayıtlar birlikte güncellenir */
export async function setHoldingPrice(db: Db, id: string, unitPrice: number, on?: ISODate): Promise<void> {
  const { error } = await db.rpc('set_holding_price', { p_holding: id, p_unit_price: unitPrice, ...(on ? { p_price_on: on } : {}) });
  if (error) throw new Error(error.message);
}

export async function deleteHolding(db: Db, id: string): Promise<void> {
  const { error } = await db.from('holdings').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- birikim hedefleri

export interface GoalRow {
  id: string;
  name: string;
  target_amount: number;
  target_date: ISODate | null;
  account_id: string | null;
  account_name: string | null;
  saved_amount: number;
  current_amount: number;
  months_left: number | null;
  monthly_needed: number | null;
  note: string | null;
}

export const goalProgress = (g: Pick<GoalRow, 'current_amount' | 'target_amount'>) =>
  Math.max(0, Math.min(1, g.current_amount / g.target_amount));

export async function fetchGoals(db: Db, budgetId: string, today: ISODate): Promise<GoalRow[]> {
  const { data, error } = await db.rpc('goal_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as GoalRow[]).map((g) => ({
    ...g, target_amount: num(g.target_amount), saved_amount: num(g.saved_amount), current_amount: num(g.current_amount),
    monthly_needed: g.monthly_needed == null ? null : num(g.monthly_needed),
  }));
}

export interface GoalForm {
  name: string;
  target: string;
  targetDate: string; // GG.AA.YYYY, isteğe bağlı
  accountId: string | null;
  saved: string;
  note: string;
}

export const emptyGoalForm = (): GoalForm => ({ name: '', target: '', targetDate: '', accountId: null, saved: '', note: '' });

export const goalFormFrom = (g: GoalRow): GoalForm => ({
  name: g.name, target: decimalText(g.target_amount), targetDate: g.target_date ? formatDateTR(g.target_date) : '',
  accountId: g.account_id, saved: g.saved_amount ? decimalText(g.saved_amount) : '', note: g.note ?? '',
});

export interface GoalInput {
  name: string;
  target: number;
  targetDate: ISODate | null;
  accountId: string | null;
  saved: number;
  note: string | null;
}

export function validateGoal(f: GoalForm): Result<GoalInput, keyof GoalForm> {
  const errors: FieldErrors<keyof GoalForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = msg('validation.goalName');
  const target = parseAmount(f.target);
  if (target == null || target <= 0) errors.target = msg('validation.goalTarget');
  let targetDate: ISODate | null = null;
  if (f.targetDate.trim()) {
    targetDate = parseDateTR(f.targetDate);
    if (!targetDate) errors.targetDate = msg('validation.goalDate');
  }
  let saved = 0;
  if (!f.accountId && f.saved.trim()) {
    const s = parseAmount(f.saved);
    if (s == null) errors.saved = msg('validation.goalSaved');
    else saved = s;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, target: target!, targetDate, accountId: f.accountId, saved, note: f.note.trim() || null } };
}

export async function saveGoal(db: Db, budgetId: string, g: GoalInput, id?: string | null): Promise<string> {
  const { data, error } = await db.rpc('save_goal', {
    p_budget: budgetId, p_name: g.name, p_target: g.target, p_target_date: g.targetDate, p_account: g.accountId,
    p_saved: g.saved, p_note: g.note, p_goal: id ?? null,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function deleteGoal(db: Db, id: string): Promise<void> {
  const { error } = await db.from('savings_goals').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- net varlık

export type NetWorthPart = 'liquid' | 'deposits' | 'holdings' | 'receivables' | 'cards' | 'loans' | 'payables';
export const netWorthKey: Record<NetWorthPart, MessageKey> = {
  liquid: 'netWorth.part.liquid', deposits: 'netWorth.part.deposits', holdings: 'netWorth.part.holdings', receivables: 'netWorth.part.receivables',
  cards: 'netWorth.part.cards', loans: 'netWorth.part.loans', payables: 'netWorth.part.payables',
};

export interface NetWorth {
  parts: { part: NetWorthPart; amount: number }[];
  assets: number;
  liabilities: number; // negatif
  total: number;
}

/** SQL parçaları + kredilerin kalan anaparası → net varlık */
export function netWorthFrom(sqlParts: { part: string; amount: number }[], loans: LoanRow[]): NetWorth {
  const loanDebt = -round2(loans.filter((l) => !l.closed_on).reduce((s, l) => s + loanSummary(l).remainingPrincipal * (l.fx_rate ?? 1), 0));
  const order: NetWorthPart[] = ['liquid', 'deposits', 'holdings', 'receivables', 'cards', 'loans', 'payables'];
  const map = new Map(sqlParts.map((p) => [p.part, num(p.amount)]));
  map.set('loans', loanDebt);
  const parts = order.map((part) => ({ part, amount: round2(map.get(part) ?? 0) }));
  // nakit eksideyse (KMH) borç tarafında sayılır
  const assets = round2(parts.reduce((s, p) => s + Math.max(p.amount, 0), 0));
  const liabilities = round2(parts.reduce((s, p) => s + Math.min(p.amount, 0), 0));
  return { parts, assets, liabilities, total: round2(assets + liabilities) };
}

export async function fetchNetWorth(db: Db, budgetId: string, today: ISODate): Promise<NetWorth> {
  const [{ data, error }, loans] = await Promise.all([
    db.rpc('net_worth_parts', { p_budget: budgetId, p_today: today }),
    fetchLoans(db, budgetId, today),
  ]);
  if (error) throw new Error(error.message);
  return netWorthFrom(data as { part: string; amount: number }[], loans);
}

export interface NetWorthSide {
  total: number;
  /** büyükten küçüğe; tutar her zaman pozitif */
  items: { part: NetWorthPart; labelKey: MessageKey; amount: number }[];
}

/**
 * Ana sayfa grafiği için: varlıklar ve borçlar iki taraf, ölçek ikisinin büyüğü.
 * Eksi nakit (KMH kullanımı) borç tarafında "Eksi bakiye (KMH)" olarak görünür.
 */
export function netWorthSides(nw: NetWorth): { assets: NetWorthSide; debts: NetWorthSide; scale: number } {
  const side = (sign: 1 | -1): NetWorthSide => {
    const items = nw.parts
      .filter((p) => p.amount * sign > 0.004)
      .map((p) => ({
        part: p.part,
        labelKey: p.part === 'liquid' && sign < 0 ? 'netWorth.part.overdraft' : netWorthKey[p.part],
        amount: round2(Math.abs(p.amount)),
      }))
      .sort((a, b) => b.amount - a.amount);
    return { total: round2(items.reduce((s, i) => s + i.amount, 0)), items };
  };
  const assets = side(1);
  const debts = side(-1);
  return { assets, debts, scale: Math.max(assets.total, debts.total, 1) };
}

// ---------------------------------------------------------------- özet ekranı kurları

export interface WatchedRate extends MarketRate {
  prev_price: number | null;
  /** önceki güne göre % değişim; önceki gün yoksa null */
  change_pct: number | null;
  /** kullanıcı seçim yapmadıysa varsayılan listedir */
  is_default: boolean;
}

/** Kurun dile göre adı: döviz adları Intl'den, altın türleri sözlükten; bilinmeyen kodda veritabanındaki ad */
export function rateName(r: Pick<MarketRate, 'code' | 'name' | 'kind'>, { t, f }: { t: Translate; f: Format }): string {
  if (r.kind === 'fx') {
    try {
      return new Intl.DisplayNames(f.tag, { type: 'currency' }).of(r.code) ?? r.name;
    } catch {
      return r.name;
    }
  }
  const key = `rates.name.${r.code}`;
  return t.has(key) ? t.dynamic(key) : r.name;
}

/** Kısa gösterim adı (kart başlığı) */
export const rateShortName = (r: Pick<MarketRate, 'code' | 'name' | 'kind'>, i18n: { t: Translate; f: Format }) => (r.kind === 'fx' ? r.code : rateName(r, i18n));

/** Kur fiyatı: küçük kurlarda daha çok ondalık */
export const rateText = (price: number, f: Format) => f.rate(price);

export async function fetchMyRates(db: Db): Promise<WatchedRate[]> {
  const { data, error } = await db.rpc('my_rates');
  if (error) throw new Error(error.message);
  return (data as WatchedRate[]).map((r) => ({
    ...r, price: num(r.price), prev_price: r.prev_price == null ? null : num(r.prev_price),
    change_pct: r.change_pct == null ? null : num(r.change_pct),
  }));
}

/** Özet ekranındaki kur listesini verilen sırayla kaydeder (en fazla 12) */
export async function setRateWatchlist(db: Db, codes: string[]): Promise<void> {
  const { error } = await db.rpc('set_rate_watchlist', { p_codes: codes });
  if (error) throw new Error(error.message);
}

/** Seçime ekle / çıkar (sıra korunur, en fazla 12) */
export function toggleCode(codes: string[], code: string): string[] {
  if (codes.includes(code)) return codes.filter((c) => c !== code);
  return codes.length >= 12 ? codes : [...codes, code];
}

// ---------------------------------------------------------------- Pro: kur ve altın alarmları

export type AlertDirection = 'above' | 'below';
export const alertDirectionKey: Record<AlertDirection, MessageKey> = { above: 'rates.alert.above', below: 'rates.alert.below' };

export interface RateAlert {
  id: string;
  code: string;
  direction: AlertDirection;
  target: number;
  /** kurulduğu andaki fiyat */
  created_price: number | null;
  /** null: bekliyor */
  triggered_at: string | null;
  triggered_price: number | null;
  created_at: string;
}

export const RATE_ALERT_MAX = 20;
const rateAlertCodes: Record<string, Msg> = {
  pro_required: msg('rates.alert.proRequired'),
  rate_alert_limit: msg('rates.alert.limit', { max: RATE_ALERT_MAX }),
  rate_alert_already_above: msg('rates.alert.alreadyAbove'),
  rate_alert_already_below: msg('rates.alert.alreadyBelow'),
};
const rateAlertError = (m: string) => new Error(m);
/** Alarm kaydedilemediyse kullanıcıya gösterilecek mesaj */
export const rateAlertErrorMessage = (e: unknown): Msg => rateAlertCodes[e instanceof Error ? e.message : String(e)] ?? entryErrorMessage(e);

/** Bekleyenler önce, sonra en yeni */
export async function fetchRateAlerts(db: Db): Promise<RateAlert[]> {
  const { data, error } = await db.from('rate_alerts').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data as RateAlert[])
    .map((a) => ({
      ...a, target: num(a.target), created_price: a.created_price == null ? null : num(a.created_price),
      triggered_price: a.triggered_price == null ? null : num(a.triggered_price),
    }))
    .sort((a, b) => Number(!!a.triggered_at) - Number(!!b.triggered_at));
}

/** Hedef fiyatı doğrular; boş ya da geçersizse hata metni */
export function validateAlertTarget(raw: string): { ok: true; value: number } | { ok: false; error: Msg } {
  const v = parseDecimal(raw);
  if (v == null || v <= 0) return { ok: false, error: msg('validation.price') };
  return { ok: true, value: v };
}

/** Alarm kurar; id verilirse düzenler ve yeniden kurar */
export async function saveRateAlert(db: Db, code: string, direction: AlertDirection, target: number, id?: string): Promise<string> {
  const { data, error } = await db.rpc('save_rate_alert', { p_code: code, p_direction: direction, p_target: target, p_alert: id ?? null });
  if (error) throw rateAlertError(error.message);
  return data as string;
}

export async function deleteRateAlert(db: Db, id: string): Promise<void> {
  const { error } = await db.from('rate_alerts').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** "≥ 45,00 ₺" / "≤ 3.100,00 ₺" */
export const alertTargetText = (a: Pick<RateAlert, 'direction' | 'target'>, f: Format) => `${a.direction === 'above' ? '≥' : '≤'} ${rateText(a.target, f)}`;

/** Hedefe kalan yüzde (her zaman pozitif); fiyat yoksa null */
export function alertDistancePct(price: number | null | undefined, target: number): number | null {
  if (!price) return null;
  return Math.round(Math.abs(target / price - 1) * 1000) / 10;
}

/** Hedef girilince yönü tahmin eder: şu anki fiyattan yüksekse "üstüne", düşükse "altına" */
export const guessDirection = (price: number, target: number): AlertDirection => (target >= price ? 'above' : 'below');

/** Forma ilk değer: şu anki fiyat, iki ondalıkla */
export const alertTargetDraft = (price: number, f: Format) => f.fixed(price, price < 1 ? 4 : 2, false);
