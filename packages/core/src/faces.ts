/**
 * Tanım kartlarının (gelir, gider, kredi, vadeli hesap, varlık, hedef) içeriği; web ve mobil aynı kartı çizer.
 */
import { BASE_CURRENCY } from './format.ts';
import { bankBadge, type Bank, type BankBadge } from './banks.ts';
import { intervalKey, monthlyEquivalent, type RecurringRow } from './entries.ts';
import type { I18n } from './i18n/index.ts';
import { loanKindKey, loanSummary, type LoanRow } from './loans.ts';
import { goalProgress, holdingGain, holdingKindKey, holdingValue, type DepositRow, type GoalRow, type HoldingRow } from './savings.ts';

export interface Face {
  badge: BankBadge;
  name: string;
  /** sağ üstteki kısa bilgi */
  corner?: string;
  /** ana tutarın başlığı */
  label?: string;
  amount?: string;
  /** tutarın altındaki ek (TL karşılığı, kendi para birimindeki tutar) */
  note?: string;
  /** vurgulu etiket */
  tag?: string;
  progress?: number;
  fields: { label: string; value: string }[];
  line?: string;
  /** kapanmış kalem soluk görünür */
  dimmed?: boolean;
}

const joinLine = (parts: (string | number | null | undefined | false)[], { f }: I18n) => {
  const s = parts.filter(Boolean).join(' · ');
  return s ? s[0].toLocaleUpperCase(f.tag) + s.slice(1) : undefined;
};
const plainBadge = (name: string) => bankBadge([], { name });

export function recurringFace(r: RecurringRow, i18n: I18n): Face {
  const { t, f } = i18n;
  const foreign = r.currency !== BASE_CURRENCY;
  const own = f.money(r.amount, r.currency);
  const sign = r.kind === 'income' ? '+' : r.kind === 'variable_expense' || (foreign && r.next_amount != null) ? '~' : '';
  const everyMonth = r.interval_months <= 1;
  return {
    badge: plainBadge(r.name),
    name: r.name,
    label: t(intervalKey[r.interval_months]),
    amount: sign + (r.next_amount == null ? own : f.money(r.next_amount)),
    note: foreign && r.next_amount != null ? own : undefined,
    fields: [
      ...(r.next_due ? [{ label: t('face.next'), value: f.shortDate(r.next_due) }] : []),
      { label: t('transactions.csv.account'), value: r.account_name ?? t('accounts.bankOrCash') },
    ],
    line: joinLine([
      everyMonth && t(r.kind === 'variable_expense' ? 'recurring.dueOn' : 'recurring.everyMonthOn', { day: f.ordinalDay(r.day_of_month) }),
      r.on_card && r.charge_day && t('recurring.chargedOn', { day: f.ordinalDay(r.charge_day) }),
      r.months_count && t(everyMonth ? 'recurring.monthsLeft' : 'recurring.timesLeft', { count: r.remaining ?? 0 }),
      !everyMonth && r.kind !== 'income' && t('recurring.monthlyEquivalent', { amount: f.money(monthlyEquivalent(r.amount, r.interval_months), r.currency) }),
    ], i18n),
  };
}

export function loanFace(l: LoanRow, banks: Bank[], i18n: I18n): Face {
  const { t, f } = i18n;
  const s = loanSummary(l);
  const base = { badge: bankBadge(banks, { name: l.lender ?? l.name }), name: l.name, corner: t(loanKindKey[l.kind]) };
  if (l.closed_on) return { ...base, fields: [], line: joinLine([l.lender, t('loans.closedOn', { date: f.shortDate(l.closed_on) })], i18n), dimmed: true };
  return {
    ...base,
    label: t('face.principalLeft'),
    amount: f.money(s.remainingPrincipal, l.currency),
    note: l.currency !== BASE_CURRENCY && l.fx_rate != null ? `≈ ${f.money(s.remainingPrincipal * l.fx_rate)}` : undefined,
    progress: s.progress,
    fields: [
      { label: t('installments.monthly'), value: f.money(s.nextPayment ?? l.payment, l.currency) },
      ...(l.next_due ? [{ label: t('transfer.detail.nextInstallment'), value: f.shortDate(l.next_due) }] : []),
      { label: t('face.paymentsLeft'), value: f.money(s.remainingPayments, l.currency) },
      { label: t('face.installmentsLeft'), value: f.number(s.remainingCount) },
    ],
    line: joinLine([l.lender, t('loans.paidOf', { paid: l.paid_count, total: l.term_count }), t(s.rateIsImplied ? 'loans.rateImplied' : 'loans.rate', { rate: f.percent(s.rate, 2) })], i18n),
  };
}

export function depositFace(d: DepositRow, banks: Bank[], i18n: I18n): Face {
  const { t, f } = i18n;
  return {
    badge: bankBadge(banks, d),
    name: d.name,
    corner: d.currency !== BASE_CURRENCY ? d.currency : undefined,
    label: t('common.balance'),
    amount: f.money(d.balance, d.currency),
    note: d.currency !== BASE_CURRENCY && d.balance_base != null ? `≈ ${f.money(d.balance_base)}` : undefined,
    tag: d.days_left ? undefined : joinLine([t('wealth.deposits.matured')], i18n),
    fields: [
      { label: t('face.maturity'), value: f.shortDate(d.deposit_end) + (d.days_left ? ` (${t('wealth.deposits.daysLeft', { count: d.days_left })})` : '') },
      { label: t('face.netInterest'), value: f.money(d.expected_interest, d.currency) },
    ],
    line: joinLine([t('wealth.deposits.annual', { rate: f.percent(d.deposit_rate, 2) }), d.withholding_rate && t('wealth.deposits.withholding', { rate: f.percent(d.withholding_rate, 2) })], i18n),
  };
}

export function holdingFace(h: HoldingRow, i18n: I18n): Face {
  const { t, f } = i18n;
  const gain = holdingGain(h);
  return {
    badge: plainBadge(h.name),
    name: h.name,
    corner: t(holdingKindKey[h.kind]),
    label: t('common.amount'),
    amount: f.money(holdingValue(h)),
    fields: [
      { label: t('wealth.holdings.quantity'), value: `${f.decimal(h.quantity)} ${h.unit}` },
      { label: t('wealth.holdings.unitPriceAria'), value: f.rate(h.unit_price) },
      ...(gain != null ? [{ label: t('face.gain'), value: `${gain >= 0 ? '+' : ''}${f.money(gain)}` }] : []),
    ],
    line: `${t('wealth.holdings.price')}: ${t(h.price_code ? 'wealth.holdings.auto' : 'wealth.holdings.manual')}, ${f.shortDate(h.price_on)}`,
  };
}

export function goalFace(g: GoalRow, i18n: I18n): Face {
  const { t, f } = i18n;
  const done = g.current_amount >= g.target_amount;
  return {
    badge: plainBadge(g.name),
    name: g.name,
    corner: f.percent(goalProgress(g), 0),
    label: t('face.saved'),
    amount: f.money(g.current_amount),
    tag: done ? t('wealth.goals.reached') : undefined,
    progress: goalProgress(g),
    fields: [
      { label: t('wealth.goals.add'), value: f.money(g.target_amount) },
      ...(done ? [] : [{ label: t('face.left'), value: f.money(g.target_amount - g.current_amount) }]),
    ],
    line: joinLine([
      done ? null : g.monthly_needed != null ? t('wealth.goals.monthlyNeeded', { date: f.shortDate(g.target_date!), amount: f.money(g.monthly_needed) })
        : g.target_date ? f.shortDate(g.target_date) : t('wealth.goals.noDate'),
      g.account_name && t('wealth.goals.fromAccount', { account: g.account_name }),
    ], i18n),
  };
}
