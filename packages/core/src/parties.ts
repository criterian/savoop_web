/**
 * Cari hesaplar: sürekli para alışverişi olan kişi ve kurumlar. Bakiye artıysa karşı taraf bize, eksiyse biz ona borçluyuz.
 * Tek seferlik borç / alacak loans.ts'teki kişisel borçlardır.
 */
import { addTransfer, type AccountRow } from './accounts.ts';
import { bankBadge } from './banks.ts';
import type { ISODate } from './dates.ts';
import { addExpense, formatDateTR, optionalTime, parseAmount, parseDateTR, type FieldErrors } from './entries.ts';
import type { Face } from './faces.ts';
import { BASE_CURRENCY } from './format.ts';
import { inputNumber } from './i18n/format.ts';
import type { I18n } from './i18n/index.ts';
import { msg, type MessageKey } from './i18n/translate.ts';
import { emptyTransactionFilter, fetchTransactionList, type TransactionListRow } from './reports.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

export type PartyType = 'person' | 'company';
export const partyTypes: PartyType[] = ['person', 'company'];
export const partyTypeKey: Record<PartyType, MessageKey> = { person: 'parties.person', company: 'parties.company' };

export interface PartyRow {
  id: string;
  name: string;
  party_type: PartyType;
  currency: string;
  /** artı: karşı taraf bize borçlu; eksi: biz ona borçluyuz */
  balance: number;
  /** TL karşılığı (kur yoksa null) */
  balance_base: number | null;
  opening_balance: number;
  exclude_from_stats: boolean;
  display_order: number | null;
  movement_count: number;
  last_on: ISODate | null;
}

export async function fetchParties(db: Db, budgetId: string, today: ISODate): Promise<PartyRow[]> {
  const { data, error } = await db.rpc('party_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return (data as PartyRow[]).map((p) => ({
    ...p, balance: Number(p.balance), balance_base: p.balance_base == null ? null : Number(p.balance_base),
    opening_balance: Number(p.opening_balance), movement_count: Number(p.movement_count),
  }));
}

const cents = (v: number) => Math.round(v * 100) / 100;

/** Alacak ve borç toplamı (TL); istatistik dışı cariler sayılmaz */
export function partyTotals(rows: PartyRow[]): { receivable: number; payable: number } {
  let receivable = 0, payable = 0;
  for (const p of rows) {
    if (p.exclude_from_stats) continue;
    const v = p.balance_base ?? (p.currency === BASE_CURRENCY ? p.balance : 0);
    if (v > 0) receivable += v;
    else payable -= v;
  }
  return { receivable: cents(receivable), payable: cents(payable) };
}

export const partyBalanceKey = (balance: number): MessageKey =>
  balance > 0 ? 'parties.theyOwe' : balance < 0 ? 'parties.youOwe' : 'parties.even';

export function partyFace(p: PartyRow, { t, f }: I18n): Face {
  return {
    badge: bankBadge([], { name: p.name }),
    name: p.name,
    corner: p.currency !== BASE_CURRENCY ? p.currency : undefined,
    label: t(partyBalanceKey(p.balance)),
    amount: f.money(Math.abs(p.balance), p.currency),
    note: p.currency !== BASE_CURRENCY && p.balance_base != null ? `≈ ${f.money(Math.abs(p.balance_base))}` : undefined,
    tag: p.exclude_from_stats ? t('accounts.statsExcluded') : undefined,
    fields: [],
    line: [t(partyTypeKey[p.party_type]), t('transactions.count', { count: p.movement_count }), p.last_on ? f.shortDate(p.last_on) : null].filter(Boolean).join(' · '),
  };
}

// ---------------------------------------------------------------- tanım formu

/** they: karşı taraf bana borçlu; me: ben ona borçluyum */
export type PartySide = 'they' | 'me';
export const partySideKey: Record<PartySide, MessageKey> = { they: 'parties.side.they', me: 'parties.side.me' };

export interface PartyForm { name: string; type: PartyType; currency: string; opening: string; side: PartySide }
export const emptyPartyForm = (): PartyForm => ({ name: '', type: 'person', currency: BASE_CURRENCY, opening: '', side: 'they' });
export const partyFormFrom = (p: PartyRow): PartyForm => ({
  name: p.name, type: p.party_type, currency: p.currency, opening: p.opening_balance ? inputNumber(Math.abs(p.opening_balance)) : '', side: p.opening_balance < 0 ? 'me' : 'they',
});

export interface PartyInput { name: string; type: PartyType; currency: string; opening: number }

export function validateParty(f: PartyForm): Result<PartyInput, keyof PartyForm> {
  const errors: FieldErrors<keyof PartyForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = msg('validation.partyName');
  let opening = 0;
  if (f.opening.trim()) {
    const v = parseAmount(f.opening);
    if (v == null || v < 0) errors.opening = msg('validation.amount');
    else if (v) opening = f.side === 'me' ? -v : v;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, type: f.type, currency: f.currency, opening } };
}

export async function addParty(db: Db, budgetId: string, p: PartyInput): Promise<string> {
  const { data, error } = await db.rpc('add_party', { p_budget: budgetId, p_name: p.name, p_type: p.type, p_opening: p.opening, p_currency: p.currency });
  if (error) throw new Error(error.message);
  return data as string;
}

/** Para birimi yalnızca hareketsiz caride değişir */
export async function updateParty(db: Db, party: Pick<PartyRow, 'id' | 'currency'>, p: PartyInput): Promise<void> {
  const { error } = await db.rpc('update_party', {
    p_party: party.id, p_name: p.name, p_type: p.type, p_opening: p.opening, p_currency: p.currency === party.currency ? null : p.currency,
  });
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------- hareket

/**
 * gave / got: para el değiştirdi (transfer; gider ya da gelir sayılmaz).
 * bought: veresiye aldım ya da benim için ödedi (gider, borcum artar). sold: ondan alacağım doğdu (gelir, alacağım artar).
 */
export type PartyMove = 'gave' | 'got' | 'bought' | 'sold';
export const partyMoves: PartyMove[] = ['gave', 'got', 'bought', 'sold'];
export const partyMoveKey: Record<PartyMove, MessageKey> = {
  gave: 'parties.move.gave', got: 'parties.move.got', bought: 'parties.move.bought', sold: 'parties.move.sold',
};
export const partyMoveHintKey: Record<PartyMove, MessageKey> = {
  gave: 'parties.hint.gave', got: 'parties.hint.got', bought: 'parties.hint.bought', sold: 'parties.hint.sold',
};
/** Para bir hesaptan çıktı ya da bir hesaba girdi mi */
export const movesMoney = (m: PartyMove) => m === 'gave' || m === 'got';

export interface PartyEntryForm {
  move: PartyMove;
  /** carinin para biriminde */
  amount: string;
  accountId: string | null;
  /** hesabın para birimi farklıysa hesaptan çıkan / hesaba giren tutar */
  accountAmount: string;
  categoryId: string | null;
  date: string;
  time: string;
  note: string;
}
export const emptyPartyEntry = (today: ISODate, accountId: string | null, time = '', move: PartyMove = 'gave'): PartyEntryForm => ({
  move, amount: '', accountId, accountAmount: '', categoryId: null, date: formatDateTR(today), time, note: '',
});

/** Hesap başka para birimindeyse iki tutar da gerekir */
export const needsAccountAmount = (f: PartyEntryForm, party: Pick<PartyRow, 'currency'>, accounts: Pick<AccountRow, 'id' | 'currency'>[]): boolean => {
  const a = accounts.find((x) => x.id === f.accountId);
  return movesMoney(f.move) && !!a && a.currency !== party.currency;
};

export interface PartyEntryInput {
  move: PartyMove; amount: number; accountId: string | null; accountAmount: number | null; categoryId: string | null;
  date: ISODate; time: string | null; note: string | null;
}

export function validatePartyEntry(
  f: PartyEntryForm, party: Pick<PartyRow, 'currency'>, accounts: Pick<AccountRow, 'id' | 'currency'>[],
): Result<PartyEntryInput, keyof PartyEntryForm> {
  const errors: FieldErrors<keyof PartyEntryForm> = {};
  const money = movesMoney(f.move);
  const amount = parseAmount(f.amount);
  if (amount == null || amount <= 0) errors.amount = msg('validation.amount');
  if (money && !f.accountId) errors.accountId = msg(f.move === 'gave' ? 'validation.fromAccount' : 'validation.toAccount');
  let accountAmount: number | null = null;
  if (needsAccountAmount(f, party, accounts)) {
    accountAmount = parseAmount(f.accountAmount);
    if (accountAmount == null || accountAmount <= 0) errors.accountAmount = msg('validation.amount');
  }
  if (f.move === 'bought' && !f.categoryId) errors.categoryId = msg('validation.category');
  const date = parseDateTR(f.date);
  if (!date) errors.date = msg('validation.date');
  const t = optionalTime(f.time);
  if (t.error) errors.time = t.error;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: {
    move: f.move, amount: amount!, accountId: money ? f.accountId : null, accountAmount, categoryId: money ? null : f.categoryId,
    date: date!, time: t.time, note: f.note.trim() || null,
  } };
}

export async function addPartyEntry(db: Db, budgetId: string, partyId: string, e: PartyEntryInput): Promise<void> {
  const common = { date: e.date, time: e.time, description: e.note };
  if (e.move === 'gave') {
    await addTransfer(db, { ...common, fromId: e.accountId!, toId: partyId, amount: e.accountAmount ?? e.amount, counterAmount: e.accountAmount == null ? null : e.amount });
  } else if (e.move === 'got') {
    await addTransfer(db, { ...common, fromId: partyId, toId: e.accountId!, amount: e.amount, counterAmount: e.accountAmount });
  } else {
    await addExpense(db, budgetId, {
      kind: e.move === 'bought' ? 'expense' : 'income', amount: e.amount, accountId: partyId, categoryId: e.categoryId,
      occurredOn: e.date, occurredTime: e.time, description: e.note,
    });
  }
}

// ---------------------------------------------------------------- ekstre

export interface PartyLine {
  row: TransactionListRow;
  /** bakiyeye etkisi, carinin para biriminde */
  delta: number;
  /** hareketten sonraki bakiye */
  after: number;
}

export function partyDelta(r: Pick<TransactionListRow, 'kind' | 'account_id' | 'amount' | 'counter_amount'>, partyId: string): number {
  if (r.account_id !== partyId) return r.counter_amount ?? r.amount;
  return r.kind === 'income' || r.kind === 'refund' ? r.amount : -r.amount;
}

/** Yeniden eskiye hareketler ve her birinden sonraki bakiye; balance bugünkü bakiye, ileri tarihliler üstüne eklenir */
export function partyStatement(rows: TransactionListRow[], partyId: string, balance: number, today: ISODate): PartyLine[] {
  const deltas = rows.map((r) => partyDelta(r, partyId));
  let after = balance + rows.reduce((s, r, i) => s + (r.occurred_on > today ? deltas[i] : 0), 0);
  return rows.map((row, i) => {
    const line = { row, delta: deltas[i], after: cents(after) };
    after -= deltas[i];
    return line;
  });
}

export const partyLineKey = (r: Pick<TransactionListRow, 'kind' | 'account_id'>, partyId: string): MessageKey => {
  if (r.kind === 'refund') return 'txn.kind.refund';
  if (r.kind === 'card_payment') return 'parties.move.card';
  if (r.kind === 'transfer') return partyMoveKey[r.account_id === partyId ? 'got' : 'gave'];
  return partyMoveKey[r.kind === 'income' ? 'sold' : 'bought'];
};

/** Satırın altındaki ayrıntı: karşı hesap ya da kategori ve not */
export function partyLineNote(r: TransactionListRow, partyId: string): string {
  const other = r.kind === 'transfer' || r.kind === 'card_payment' ? (r.account_id === partyId ? r.counter_account : r.account) : r.category;
  // sunucu notsuz transfere "Transfer" yazar
  const note = r.kind === 'transfer' && r.description === 'Transfer' ? null : r.description;
  return [r.occurred_time, other, note].filter(Boolean).join(' · ');
}

export const PARTY_LINES = 1000;

export const fetchPartyRows = (db: Db, budgetId: string, partyId: string, periodStartDay: number, today: ISODate) =>
  fetchTransactionList(db, budgetId, { ...emptyTransactionFilter(), preset: 'all', accounts: [partyId] }, periodStartDay, today, 0, PARTY_LINES);
