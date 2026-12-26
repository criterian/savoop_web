import { bankBadge, debtTotals, partyBalanceKey, partyTotals, userOrder, type AccountRow, type Bank, type CardSnapshot, type DebtRow, type I18n, type InstallmentRow, type LoanSnapshot, type PartyRow } from "@savoop/core";
import Link from "next/link";
import type { ReactNode } from "react";

import { ItemBox } from "@/components/item-box";
import { MoreDetails } from "@/components/more-details";

/** Kapalıyken görünen satır sayısı */
const SHOWN = 5;

function Panel({ title, total, note, negative, href, rows, empty, i18n: { t } }: {
  title: string; total: string; note?: string; negative?: boolean; href: string; rows: ReactNode[]; empty?: string; i18n: I18n;
}) {
  const list = (items: ReactNode[]) => <ul className="flex flex-col gap-2 pt-2">{items}</ul>;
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

/** Özet: hesaplar kullanıcının sırasıyla; sıralanmadıysa bakiyesi büyük olan (eksi dahil) başta */
export function AccountsPanel({ accounts, balance, banks, i18n }: { accounts: AccountRow[]; balance: number; banks: Bank[]; i18n: I18n }) {
  const { t, f } = i18n;
  const size = (a: AccountRow) => Math.abs(a.balance_base ?? a.balance);
  return (
    <Panel title={t("nav.accounts")} total={f.money(balance)} negative={balance < 0} href="/accounts" empty={t("accounts.empty")} i18n={i18n}
      rows={userOrder(accounts, (a, b) => size(b) - size(a)).map((a) => (
        <ItemBox key={a.id} href={`/transactions?hesap=${a.id}`} badge={bankBadge(banks, a.kind === "bank" ? a : { name: a.name })} name={a.name}
          amount={f.money(a.balance, a.currency)} negative={a.balance < 0} note={a.balance < 0 ? t("accounts.overdraftInUse") : undefined} sub={a.exclude_from_stats ? t("accounts.statsExcluded") : undefined} />
      ))} />
  );
}

/** Özet: kartlar kullanıcının sırasıyla; sıralanmadıysa son ödemesi en yakın olan başta. Tahmini ekstre (~) günü gelmemiş abonelikleri de içerir, toplam borcu aşabilir. */
export function CardsPanel({ cards, total, banks, i18n }: { cards: CardSnapshot[]; total: number; banks: Bank[]; i18n: I18n }) {
  const { t, f } = i18n;
  return (
    <Panel title={t("nav.cards")} total={f.money(total)} href="/cards" empty={t("cards.empty")} i18n={i18n}
      rows={cards.map(({ card, debt, remaining, next, nextEstimate }) => (
        <ItemBox key={card.id} href={next ? "/cards?g=ekstre" : "/cards"} badge={bankBadge(banks, card)} name={card.name} amount={f.money(debt)}
          sub={[card.exclude_from_stats ? t("accounts.statsExcluded") : null, next ? null : t("overview.cardNoDue")].filter(Boolean).join(" · ") || undefined}
          fields={[
            ...(next ? [{ label: t("overview.cardDue", { date: f.shortDate(next.due_date) }), value: `${nextEstimate ? "~" : ""}${f.money(next.remaining)}` }] : []),
            ...(remaining != null ? [{ label: t("overview.limitLeft"), value: `~${f.money(remaining)}` }] : []),
          ]} />
      ))} />
  );
}

/** Özet: süren krediler; tutar kalan anapara. Kredi yoksa bölüm görünmez. */
export function LoansPanel({ loans, total, banks, i18n }: { loans: LoanSnapshot[]; total: number; banks: Bank[]; i18n: I18n }) {
  const { t, f } = i18n;
  if (!loans.length) return null;
  return (
    <Panel title={t("nav.loans")} total={f.money(total)} note={t("netWorth.part.loans")} href="/loans" i18n={i18n}
      rows={loans.map(({ loan: l, summary: s }) => (
        <ItemBox key={l.id} href="/loans" badge={bankBadge(banks, { name: l.lender ?? l.name })} name={l.name} amount={f.money(s.remainingPrincipal, l.currency)}
          sub={t("loans.paidOf", { paid: l.paid_count, total: l.term_count })} progress={s.progress}
          fields={[
            { label: t("installments.monthly"), value: f.money(s.nextPayment ?? l.payment, l.currency) },
            ...(l.next_due ? [{ label: t("transfer.detail.nextInstallment"), value: f.shortDate(l.next_due) }] : []),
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
        <ItemBox key={p.id} href="/installments" badge={bankBadge(banks, cards.find((c) => c.card.id === p.card_account_id)?.card ?? { name: p.card_name })}
          name={p.description} amount={f.money(p.remaining_amount)} progress={p.paid_count / Math.max(1, p.installment_count)}
          sub={`${p.card_name} · ${t("loans.paidOf", { paid: p.paid_count, total: p.installment_count })}`}
          fields={[
            { label: t("installments.monthly"), value: f.money(p.per_installment) },
            ...(p.next_due ? [{ label: t("transfer.detail.nextInstallment"), value: f.shortDate(p.next_due) }] : []),
          ]} />
      ))} />
  );
}

/** Özet: cari hesaplar; bakiyesi büyük olan başta. Cari yoksa bölüm görünmez. */
export function PartiesPanel({ parties, i18n }: { parties: PartyRow[]; i18n: I18n }) {
  const { t, f } = i18n;
  if (!parties.length) return null;
  const totals = partyTotals(parties);
  const size = (p: PartyRow) => Math.abs(p.balance_base ?? p.balance);
  return (
    <Panel title={t("nav.parties")} total={f.money(totals.receivable - totals.payable)} negative={totals.receivable < totals.payable} href="/parties" i18n={i18n}
      note={`${t("debts.receivableTotal", { amount: f.money(totals.receivable) })} · ${t("debts.payableTotal", { amount: f.money(totals.payable) })}`}
      rows={[...parties].sort((a, b) => size(b) - size(a)).map((p) => (
        <ItemBox key={p.id} href={`/parties?cari=${p.id}`} badge={bankBadge([], { name: p.name })} name={p.name} amount={f.money(Math.abs(p.balance), p.currency)} negative={p.balance < 0}
          sub={[t(partyBalanceKey(p.balance)), p.exclude_from_stats ? t("accounts.statsExcluded") : null].filter(Boolean).join(" · ")} />
      ))} />
  );
}

/** Özet: kapanmamış tek seferlik borç ve alacaklar. Kayıt yoksa bölüm görünmez. */
export function DebtsPanel({ debts, i18n }: { debts: DebtRow[]; i18n: I18n }) {
  const { t, f } = i18n;
  if (!debts.length) return null;
  const totals = debtTotals(debts);
  return (
    <Panel title={t("nav.debts")} total={f.money(totals.receivable - totals.payable)} negative={totals.receivable < totals.payable} href="/debts" i18n={i18n}
      note={`${t("debts.receivableTotal", { amount: f.money(totals.receivable) })} · ${t("debts.payableTotal", { amount: f.money(totals.payable) })}`}
      rows={debts.map((d) => (
        <ItemBox key={d.id} href="/debts" badge={bankBadge([], { name: d.person })} name={d.person} amount={f.money(d.remaining, d.currency)} negative={d.direction === "borrowed"}
          sub={[t(d.direction === "lent" ? "debts.receivable" : "debts.payable"), d.due_date ? t("debts.due", { date: f.shortDate(d.due_date) }) : null, d.exclude_from_stats ? t("accounts.statsExcluded") : null].filter(Boolean).join(" · ")} />
      ))} />
  );
}
