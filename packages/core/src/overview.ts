// Özet ekranı: günlere ayrılmış ödeme takvimi ve kartların, kredilerin, taksitlerin kısa durumu. Web ve mobil aynı listeyi gösterir.

import { fetchUpcoming, upcomingTitle, type CardSummary, type UpcomingRow } from './api.ts';
import type { CardDebt } from './card-debt.ts';
import { cardLimitInfo } from './card-limit.ts';
import { addDays, type ISODate } from './dates.ts';
import type { InstallmentRow, OccurrenceRow, StatementRow } from './entries.ts';
import type { Translate } from './i18n/translate.ts';
import { loanSummary, type LoanRow } from './loans.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };

/** Takvimin ileri baktığı gün sayısı */
export const AGENDA_DAYS = 30;
/** Günü geçmiş ödemeler için geriye bakılan gün sayısı */
const OVERDUE_DAYS = 90;
/** Geçmişte kalınca "günü geçti" sayılanlar; hesap kesimi, vade sonu ve KMH günü geçince iş bırakmaz */
const canBeOverdue: UpcomingRow['kind'][] = ['card_due', 'fixed_expense', 'variable_expense', 'debt_in', 'debt_out', 'planned'];

export type AgendaKind = UpcomingRow['kind'] | 'card_charge' | 'income' | 'card_payment';

export interface AgendaItem {
  key: string;
  date: ISODate;
  kind: AgendaKind;
  title: string;
  account: string | null;
  amount: number | null;
  estimate: boolean;
  /** out: hesaptan çıkar, in: hesaba girer, none: bugün hesabı etkilemez (kesim, karttan çekim, vade sonu) */
  flow: 'out' | 'in' | 'none';
  /** son ödeme tatile geldiği için kaydıysa asıl gün */
  shiftedFrom: ISODate | null;
  statement: StatementRow | null;
  occurrence: OccurrenceRow | null;
  /** ödendi ya da (gelirse) geldi; ödenecek toplama girmez */
  paid: boolean;
  /** minimumu ödenen ekstrenin kalanı; satır ödenmiş sayılır, amount ödenen kısımdır */
  left: number | null;
}

export type AgendaGroupKey = 'overdue' | 'today' | 'week' | 'later' | 'paid';

export interface AgendaGroup {
  key: AgendaGroupKey;
  items: AgendaItem[];
  /** hesaptan çıkacak toplam */
  out: number;
}

/** Dönem içinde yapılan kart ödemesi */
export interface CardPaymentRow { id: string; occurred_on: ISODate; amount: number; statement_id: string | null; card_id: string | null }

export async function fetchCardPayments(db: Db, budgetId: string, from: ISODate, to: ISODate): Promise<CardPaymentRow[]> {
  const { data, error } = await db.from('transactions').select('id, occurred_on, amount_base, statement_id, counter_account_id')
    .eq('budget_id', budgetId).eq('kind', 'card_payment').is('deleted_at', null).gte('occurred_on', from).lte('occurred_on', to).order('created_at');
  if (error) throw new Error(error.message);
  return (data as { id: string; occurred_on: ISODate; amount_base: number; statement_id: string | null; counter_account_id: string | null }[])
    .map((r) => ({ id: r.id, occurred_on: r.occurred_on, amount: Number(r.amount_base), statement_id: r.statement_id, card_id: r.counter_account_id }));
}

/** Takvim satırının başlığı: "Opet · son ödeme", "Opet · kart ödemesi" */
export function agendaTitle(i: Pick<AgendaItem, 'kind' | 'title'>, t: Translate): string {
  if (i.kind === 'income' || i.kind === 'card_charge') return i.title;
  if (i.kind === 'card_payment') return `${i.title} · ${t('txn.kind.card_payment')}`;
  return upcomingTitle({ kind: i.kind, title: i.title }, t);
}

/** Yaklaşanlar ve ödenmeden günü geçenler */
export async function fetchAgendaRows(db: Db, budgetId: string, today: ISODate): Promise<UpcomingRow[]> {
  const [past, next] = await Promise.all([
    fetchUpcoming(db, budgetId, addDays(today, -OVERDUE_DAYS), OVERDUE_DAYS - 1),
    fetchUpcoming(db, budgetId, today, AGENDA_DAYS),
  ]);
  return [...past.filter((u) => canBeOverdue.includes(u.kind)), ...next];
}

function flowOf(kind: UpcomingRow['kind']): AgendaItem['flow'] {
  if (kind === 'debt_in') return 'in';
  return kind === 'card_statement' || kind === 'deposit_due' ? 'none' : 'out';
}

/** Kesilmiş ekstrenin minimumu ödendi, kalanı duruyor */
const minPaid = (s: StatementRow) =>
  (s.phase === 'due' || s.phase === 'overdue') && s.min_payment > 0 && s.remaining > 0 && s.paid >= s.min_payment - 0.005;

/**
 * Takvim: günü geçen, bugün, sonraki 7 gün ve sonrası. "Bugün" boş olsa da döner, diğer gruplar yalnızca doluysa.
 * Ödenenler günü gelmediyse kendi gününde, geçtiyse paidSince'ten bu yana en yenisi başta "paid" grubunda durur.
 * Minimumu ödenen ekstre de ödenmiş sayılır; kalanı satırda yazar ve oradan ödenebilir.
 * Kesilmeden ödenen ekstre son ödeme gününde değil ödemenin yapıldığı günde görünür; ekstresi ödenmiş satırda durmayan her kart ödemesi böyledir.
 * Düzenli gelirler ve karttan çekilecek ödemeler tekrarlardan eklenir; karttakiler toplama girmez (ekstreyle ödenir).
 */
export function buildAgenda(
  rows: UpcomingRow[], statements: StatementRow[], occurrences: OccurrenceRow[], today: ISODate, paidSince: ISODate = today,
  payments: CardPaymentRow[] = [], cards: Pick<CardSummary, 'id' | 'name'>[] = [],
): AgendaGroup[] {
  const until = addDays(today, AGENDA_DAYS);
  const items: AgendaItem[] = rows.map((u, i) => ({
    key: `u${i}`, date: u.due_date, kind: u.kind, title: u.title, account: u.account_name, amount: u.amount, estimate: u.is_estimate,
    flow: flowOf(u.kind),
    shiftedFrom: u.original_due_date && u.original_due_date !== u.due_date ? u.original_due_date : null,
    statement: u.kind === 'card_due' ? statements.find((s) => s.card_name === u.title && s.due_date === u.due_date && s.phase !== 'paid') ?? null : null,
    occurrence: u.kind === 'fixed_expense' || u.kind === 'variable_expense'
      ? occurrences.find((o) => !o.on_card && o.kind === u.kind && o.name === u.title && o.due_date === u.due_date) ?? null : null,
    paid: false, left: null,
  }));
  const paidInRange = (d: ISODate) => d >= paidSince && d <= until;
  for (const i of items) {
    if (i.statement && minPaid(i.statement)) Object.assign(i, { paid: true, amount: i.statement.paid, left: i.statement.remaining, estimate: false, shiftedFrom: null });
  }
  const shownPaid = new Set(items.filter((i) => i.paid && paidInRange(i.date)).map((i) => i.statement?.id));
  for (const s of statements) {
    if (s.phase !== 'paid' || s.statement_date > today || !paidInRange(s.due_date)) continue;
    items.push({
      key: `s${s.id}`, date: s.due_date, kind: 'card_due', title: s.card_name, account: null, amount: s.paid || s.total, estimate: false,
      flow: 'out', shiftedFrom: null, statement: null, occurrence: null, paid: true, left: null,
    });
    shownPaid.add(s.id);
  }
  for (const p of payments) {
    if (!paidInRange(p.occurred_on) || (p.statement_id && shownPaid.has(p.statement_id))) continue;
    items.push({
      key: `p${p.id}`, date: p.occurred_on, kind: 'card_payment', title: cards.find((c) => c.id === p.card_id)?.name ?? '', account: null, amount: p.amount,
      estimate: false, flow: 'out', shiftedFrom: null, statement: null, occurrence: null, paid: true, left: null,
    });
  }
  for (const o of occurrences) {
    const income = o.kind === 'income';
    // karttaki kalemin tutarı çekim gününden önce de girilebilir; o gün gelmeden ödenmiş sayılmaz
    const paid = o.phase === 'done' && !(o.on_card && o.due_date > today);
    if (o.phase === 'skipped' || o.due_date > until || !(paid || income || o.on_card)) continue;
    if (paid && !paidInRange(o.due_date)) continue;
    // karttan çekilenin günü geçince yapılacak bir şey kalmaz
    if (!paid && !income && o.due_date < today) continue;
    items.push({
      key: `o${o.id}`, date: o.due_date, kind: income ? 'income' : o.on_card ? 'card_charge' : o.kind, title: o.name, account: o.account_name,
      amount: o.actual_amount ?? o.expected_amount, estimate: o.actual_amount == null && (o.kind === 'variable_expense' || o.original_amount != null),
      flow: income ? 'in' : o.on_card ? 'none' : 'out', shiftedFrom: null, statement: null, occurrence: o, paid, left: null,
    });
  }
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const week = addDays(today, 7);
  const groupOf = ({ date: d, paid }: AgendaItem): AgendaGroupKey => (d < today ? (paid ? 'paid' : 'overdue') : d === today ? 'today' : d <= week ? 'week' : 'later');
  return (['overdue', 'today', 'week', 'later', 'paid'] as const)
    .map((key) => {
      const list = items.filter((i) => groupOf(i) === key && (key !== 'paid' || paidInRange(i.date)));
      if (key === 'paid') list.reverse();
      return { key, items: list, out: list.reduce((n, i) => n + (i.flow === 'out' && !i.paid ? Math.round((i.amount ?? 0) * 100) : 0), 0) / 100 };
    })
    .filter((g) => g.key === 'today' || g.items.length > 0);
}

export interface CardSnapshot {
  card: CardSummary;
  /** gelecek taksitler dahil toplam borç */
  debt: number;
  remaining: number | null;
  /** ödenmemiş en erken ekstre */
  next: StatementRow | null;
  /** next tutarı tahmin mi: takvimdeki satırla aynı bilgi; takvimin dışındaysa kesilmemiş ekstre tahmindir */
  nextEstimate: boolean;
}

/** Kartların kısa durumu: son ödemesi en yakın olan başta, ödenecek ekstresi olmayanlar sonda */
/** Kartların toplam borcu; istatistik dışı kartlar sayılmaz */
export const cardDebtTotal = (cards: CardSnapshot[]): number =>
  cards.reduce((n, c) => n + (c.card.exclude_from_stats ? 0 : Math.round(c.debt * 100)), 0) / 100;

export function cardSnapshots(cards: CardSummary[], debts: Record<string, CardDebt>, statements: StatementRow[], rows: UpcomingRow[]): CardSnapshot[] {
  const rowsOut = cards
    .map((card) => {
      const next = statements
        .filter((s) => s.card_account_id === card.id && s.phase !== 'paid' && s.remaining > 0)
        .sort((a, b) => a.due_date.localeCompare(b.due_date))[0] ?? null;
      const row = next && rows.find((u) => u.kind === 'card_due' && u.title === next.card_name && u.due_date === next.due_date);
      return {
        card, debt: Math.max(debts[card.id]?.debt ?? 0, 0), remaining: cardLimitInfo(cards, debts, card).remaining,
        next, nextEstimate: row ? row.is_estimate : next?.phase === 'open',
      };
    });
  // elle sıralandıysa kullanıcının sırası, yoksa son ödemesi en yakın olan başta
  return cards.some((c) => c.display_order != null) ? rowsOut
    : rowsOut.sort((a, b) => (a.next?.due_date ?? '9999').localeCompare(b.next?.due_date ?? '9999') || b.debt - a.debt);
}

const byNextDue = (a: { next_due: ISODate | null }, b: { next_due: ISODate | null }) => (a.next_due ?? '9999').localeCompare(b.next_due ?? '9999');

export interface LoanSnapshot { loan: LoanRow; summary: ReturnType<typeof loanSummary> }

/** Süren krediler, sıradaki taksidi en yakın olan başta; total: kalan anapara (TL) */
export function loanSnapshots(loans: LoanRow[]): { rows: LoanSnapshot[]; total: number } {
  const rows = loans.map((loan) => ({ loan, summary: loanSummary(loan) })).filter((x) => x.summary.remainingCount > 0)
    .sort((a, b) => byNextDue(a.loan, b.loan));
  return { rows, total: rows.reduce((n, x) => n + Math.round(x.summary.remainingPrincipal * (x.loan.fx_rate ?? 1) * 100), 0) / 100 };
}

/** Süren taksitli alışverişler, sıradaki taksidi en yakın olan başta; total: kalan tutar */
export function openInstallments(plans: InstallmentRow[]): { rows: InstallmentRow[]; total: number } {
  const rows = plans.filter((p) => p.status === 'active' && p.remaining_amount > 0).sort(byNextDue);
  return { rows, total: rows.reduce((n, p) => n + Math.round(p.remaining_amount * 100), 0) / 100 };
}
