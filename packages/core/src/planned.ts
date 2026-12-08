/**
 * Tek seferlik planlı gider / gelir: muhtemel harcamalar ve düzensiz gelirler.
 * "Bekleniyor" olanlar projeksiyona ve nakit akışına girer; "belki" olanlar ayrı senaryo olarak gösterilir.
 */
import type { ISODate } from './dates.ts';
import { inputNumber } from './i18n/format.ts';
import { msg, type MessageKey } from './i18n/translate.ts';
import { attachTimes, formatDateTR, optionalTime, parseAmount, parseDateTR, withEntryTime, type FieldErrors } from './entries.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

export type PlannedKind = 'expense' | 'income';
export type PlannedCertainty = 'expected' | 'possible';

export const plannedKindKey: Record<PlannedKind, MessageKey> = { expense: 'planned.kind.expense', income: 'planned.kind.income' };
export const certaintyKey: Record<PlannedCertainty, MessageKey> = { expected: 'planned.certainty.expected', possible: 'planned.certainty.possible' };

export interface PlannedRow {
  id: string;
  kind: PlannedKind;
  name: string;
  amount: number;
  due_date: ISODate;
  /** SS:DD:SS; çoğu kalemde boş */
  due_time?: string | null;
  certainty: PlannedCertainty;
  account_id: string | null;
  account_name: string | null;
  category_id: string | null;
  category_name: string | null;
  note: string | null;
  transaction_id: string | null;
  done_amount: number | null;
  done_on: ISODate | null;
}

export async function fetchPlanned(db: Db, budgetId: string, today: ISODate): Promise<PlannedRow[]> {
  const { data, error } = await db.rpc('planned_overview', { p_budget: budgetId, p_today: today });
  if (error) throw new Error(error.message);
  return attachTimes(db, 'planned_items', 'due_time', (data as PlannedRow[]).map((r) => ({
    ...r, amount: Number(r.amount), done_amount: r.done_amount == null ? null : Number(r.done_amount),
  })));
}

/** Henüz gerçekleşmemiş kalemlerin toplamları (önümüzdeki günler için) */
export function plannedTotals(rows: PlannedRow[]) {
  const t = { expectedExpense: 0, expectedIncome: 0, possibleExpense: 0, possibleIncome: 0 };
  for (const r of rows) {
    if (r.transaction_id) continue;
    const expense = r.kind === 'expense';
    if (r.certainty === 'expected') {
      if (expense) t.expectedExpense += r.amount;
      else t.expectedIncome += r.amount;
    } else if (expense) t.possibleExpense += r.amount;
    else t.possibleIncome += r.amount;
  }
  return t;
}

export interface PlannedForm {
  kind: PlannedKind;
  name: string;
  amount: string;
  dueDate: string; // GG.AA.YYYY
  dueTime: string; // SS:DD, boş olabilir
  certainty: PlannedCertainty;
  accountId: string | null; // null: varsayılan hesap
  note: string;
}

export const emptyPlannedForm = (kind: PlannedKind = 'expense'): PlannedForm => ({
  kind, name: '', amount: '', dueDate: '', dueTime: '', certainty: 'expected', accountId: null, note: '',
});

export const plannedFormFrom = (r: PlannedRow): PlannedForm => ({
  kind: r.kind, name: r.name, amount: inputNumber(r.amount), dueDate: formatDateTR(r.due_date), dueTime: r.due_time?.slice(0, 5) ?? '',
  certainty: r.certainty, accountId: r.account_id, note: r.note ?? '',
});

export interface PlannedInput {
  kind: PlannedKind;
  name: string;
  amount: number;
  dueDate: ISODate;
  /** SS:DD ya da null (düzenlemede kayıtlı saat korunur) */
  time: string | null;
  certainty: PlannedCertainty;
  accountId: string | null;
  note: string | null;
}

export function validatePlanned(f: PlannedForm): Result<PlannedInput, keyof PlannedForm> {
  const errors: FieldErrors<keyof PlannedForm> = {};
  const name = f.name.trim();
  if (!name) errors.name = f.kind === 'income' ? msg('validation.plannedIncomeName') : msg('validation.plannedExpenseName');
  const amount = parseAmount(f.amount);
  if (amount == null || amount <= 0) errors.amount = msg('validation.plannedAmount');
  const dueDate = parseDateTR(f.dueDate);
  if (!dueDate) errors.dueDate = msg('validation.plannedDate');
  const t = optionalTime(f.dueTime);
  if (t.error) errors.dueTime = t.error;
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { kind: f.kind, name, amount: amount!, dueDate: dueDate!, time: t.time, certainty: f.certainty, accountId: f.accountId, note: f.note.trim() || null },
  };
}

export async function addPlanned(db: Db, budgetId: string, p: PlannedInput): Promise<string> {
  const { data, error } = await withEntryTime(db.rpc('add_planned', {
    p_budget: budgetId, p_kind: p.kind, p_name: p.name, p_amount: p.amount, p_due: p.dueDate,
    p_certainty: p.certainty, p_account: p.accountId, p_note: p.note,
  }), p.time);
  if (error) throw new Error(error.message);
  return data as string;
}

export async function updatePlanned(db: Db, id: string, p: PlannedInput): Promise<void> {
  const { error } = await withEntryTime(db.rpc('update_planned', {
    p_item: id, p_name: p.name, p_amount: p.amount, p_due: p.dueDate,
    p_certainty: p.certainty, p_account: p.accountId, p_note: p.note,
  }), p.time);
  if (error) throw new Error(error.message);
}

/** Gerçekleşti: gerçek tutar ve tarihle işlem oluşturur */
export async function completePlanned(db: Db, id: string, amount: number, on: ISODate, accountId?: string | null, time?: string | null): Promise<void> {
  const { error } = await withEntryTime(db.rpc('complete_planned', { p_item: id, p_amount: amount, p_on: on, p_account: accountId ?? null }), time);
  if (error) throw new Error(error.message);
}

/** Gerçekleşti işaretini geri alır (oluşan işlem silinir) */
export async function reopenPlanned(db: Db, id: string): Promise<void> {
  const { error } = await db.rpc('reopen_planned', { p_item: id });
  if (error) throw new Error(error.message);
}

export async function deletePlanned(db: Db, id: string): Promise<void> {
  const { error } = await db.from('planned_items').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
