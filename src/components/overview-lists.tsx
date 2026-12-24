import { bankBadge, type AccountRow, type Bank, type CardSnapshot, type I18n } from "@savoop/core";
import Link from "next/link";
import type { ReactNode } from "react";

import { BankBadge } from "@/components/bank-badge";
import { MoreDetails } from "@/components/more-details";

/** Kapalıyken görünen satır sayısı */
const SHOWN = 5;

function Panel({ title, total, negative, href, rows, empty, i18n: { t } }: {
  title: string; total: string; negative?: boolean; href: string; rows: ReactNode[]; empty: string; i18n: I18n;
}) {
  const list = (items: ReactNode[]) => <ul className="flex flex-col divide-y divide-line">{items}</ul>;
  return (
    <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Link href={href} className="text-xs font-semibold text-primary underline-offset-2 hover:underline">{t("overview.seeAll")}</Link>
      </div>
      <span className={`font-display text-xl font-semibold tabular-nums ${negative ? "text-accent-text" : ""}`}>{total}</span>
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
