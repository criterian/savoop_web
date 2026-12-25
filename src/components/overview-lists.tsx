import { bankBadge, type AccountRow, type Bank, type CardSnapshot, type I18n, type InstallmentRow, type LoanSnapshot } from "@savoop/core";
import Link from "next/link";
import type { ReactNode } from "react";

import { BankBadge } from "@/components/bank-badge";
import { MoreDetails } from "@/components/more-details";

/** Kapalıyken görünen satır sayısı */
const SHOWN = 5;

function Panel({ title, total, note, negative, href, rows, empty, i18n: { t } }: {
  title: string; total: string; note?: string; negative?: boolean; href: string; rows: ReactNode[]; empty?: string; i18n: I18n;
}) {
  const list = (items: ReactNode[]) => <ul className="flex flex-col divide-y divide-line">{items}</ul>;
  return (
    <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Link href={href} className="text-xs font-semibold text-primary underline-offset-2 hover:underline">{t("overview.seeAll")}</Link>
      </div>
      <span className={`font-display text-xl font-semibold tabular-nums ${negative ? "text-accent-text" : ""}`}>{total}</span>
      {note ? <span className="text-xs text-muted">{note}</span> : null}
      {rows.length ? list(rows.slice(0, SHOWN)) : <p className="text-sm text-muted">{empty}</p>}
      {rows.length > SHOWN ? (
        <MoreDetails more={t("overview.more", { count: rows.length - SHOWN })} less={t("common.close")}>{list(rows.slice(SHOWN))}</MoreDetails>
      ) : null}
    </section>
  );
}

const row = "-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface-alt";

/** Özet: hesaplar, bakiyesi büyük olan (eksi dahil) başta */
export function AccountsPanel({ accounts, balance, banks, i18n }: { accounts: AccountRow[]; balance: number; banks: Bank[]; i18n: I18n }) {
  const { t, f } = i18n;
  const size = (a: AccountRow) => Math.abs(a.balance_base ?? a.balance);
  return (
    <Panel title={t("nav.accounts")} total={f.money(balance)} negative={balance < 0} href="/accounts" empty={t("accounts.empty")} i18n={i18n}
      rows={[...accounts].sort((a, b) => size(b) - size(a)).map((a) => (
        <li key={a.id}>
          <Link href={`/transactions?hesap=${a.id}`} className={row}>
            <BankBadge badge={bankBadge(banks, a.kind === "bank" ? a : { name: a.name })} size={28} />
            <span className="min-w-0 flex-1 truncate text-sm">{a.name}</span>
            <span className="flex flex-col items-end">
              <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${a.balance < 0 ? "text-accent-text" : ""}`}>{f.money(a.balance, a.currency)}</span>
              {a.balance < 0 ? <span className="text-xs text-accent-text">{t("accounts.overdraftInUse")}</span> : null}
            </span>
          </Link>
        </li>
      ))} />
  );
}

/** Özet: kartlar, son ödemesi en yakın olan başta. Tahmini ekstre (~) günü gelmemiş abonelikleri de içerir, toplam borcu aşabilir. */
export function CardsPanel({ cards, total, banks, i18n }: { cards: CardSnapshot[]; total: number; banks: Bank[]; i18n: I18n }) {
  const { t, f } = i18n;
  return (
    <Panel title={t("nav.cards")} total={f.money(total)} href="/cards" empty={t("cards.empty")} i18n={i18n}
      rows={cards.map(({ card, debt, remaining, next, nextEstimate }) => (
        <li key={card.id}>
          <Link href={next ? "/cards?g=ekstre" : "/cards"} className={row}>
            <BankBadge badge={bankBadge(banks, card)} size={28} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm">{card.name}</span>
              <span className="text-xs text-muted tabular-nums">
                {next ? t("overview.cardNext", { date: f.shortDate(next.due_date), amount: `${nextEstimate ? "~" : ""}${f.money(next.remaining)}` }) : t("overview.cardNoDue")}
              </span>
              {remaining != null ? <span className="text-xs text-muted tabular-nums">{t("cards.limit")} · {t("cards.limitRemaining", { amount: f.money(remaining) })}</span> : null}
            </span>
            <span className="text-sm font-semibold tabular-nums whitespace-nowrap">{f.money(debt)}</span>
          </Link>
        </li>
      ))} />
  );
}

/** Kredi ve taksit satırı: kalan tutar, kaçıncı taksitte olduğu ve sıradaki ödeme */
function PlanRow({ href, badge, name, lines, amount, progress }: {
  href: string; badge: ReturnType<typeof bankBadge>; name: string; lines: string[]; amount: string; progress: number;
}) {
  return (
    <li>
      <Link href={href} className={row}>
        <BankBadge badge={badge} size={28} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate">{name}</span>
            <span className="font-semibold tabular-nums whitespace-nowrap">{amount}</span>
          </span>
          {lines.map((l) => <span key={l} className="text-xs text-muted tabular-nums">{l}</span>)}
          <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-surface-alt">
            <span className="block h-1 rounded-full bg-primary" style={{ width: `${progress * 100}%` }} />
          </span>
        </span>
      </Link>
    </li>
  );
}

/** Özet: süren krediler; tutar kalan anapara. Kredi yoksa bölüm görünmez. */
export function LoansPanel({ loans, total, banks, i18n }: { loans: LoanSnapshot[]; total: number; banks: Bank[]; i18n: I18n }) {
  const { t, f } = i18n;
  if (!loans.length) return null;
  return (
    <Panel title={t("nav.loans")} total={f.money(total)} note={t("netWorth.part.loans")} href="/loans" i18n={i18n}
      rows={loans.map(({ loan: l, summary: s }) => (
        <PlanRow key={l.id} href="/loans" badge={bankBadge(banks, { name: l.lender ?? l.name })} name={l.name} amount={f.money(s.remainingPrincipal, l.currency)} progress={s.progress}
          lines={[
            `${t("loans.paidOf", { paid: l.paid_count, total: l.term_count })} · ${t("recurring.perMonth", { amount: f.money(s.nextPayment ?? l.payment, l.currency) })}`,
            ...(l.next_due ? [t("recurring.next", { date: f.shortDate(l.next_due) })] : []),
          ]} />
      ))} />
  );
}

/** Özet: süren taksitli alışverişler. Taksit yoksa bölüm görünmez. */
export function InstallmentsPanel({ plans, total, cards, banks, i18n }: { plans: InstallmentRow[]; total: number; cards: CardSnapshot[]; banks: Bank[]; i18n: I18n }) {
  const { t, f } = i18n;
  if (!plans.length) return null;
  return (
    <Panel title={t("nav.installments")} total={f.money(total)} note={t("overview.installmentsNote")} href="/installments" i18n={i18n}
      rows={plans.map((p) => (
        <PlanRow key={p.id} href="/installments" badge={bankBadge(banks, cards.find((c) => c.card.id === p.card_account_id)?.card ?? { name: p.card_name })}
          name={p.description} amount={f.money(p.remaining_amount)} progress={p.paid_count / Math.max(1, p.installment_count)}
          lines={[
            `${p.card_name} · ${t("loans.paidOf", { paid: p.paid_count, total: p.installment_count })}`,
            `${t("recurring.perMonth", { amount: f.money(p.per_installment) })}${p.next_due ? ` · ${t("recurring.next", { date: f.shortDate(p.next_due) })}` : ""}`,
          ]} />
      ))} />
  );
}
