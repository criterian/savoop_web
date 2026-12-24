import { transactionNote, transactionTitle, type I18n, type ISODate, type TransactionListRow } from "@savoop/core";
import Link from "next/link";

import { transactionEditHref } from "@/lib/transaction-link";

/** Özet: bütün hesap ve kartlardaki son işlemler; satır düzenlemeye, transferlerde hesabın hareketlerine götürür */
export function RecentTransactions({ rows, today, i18n }: { rows: TransactionListRow[]; today: ISODate; i18n: I18n }) {
  const { t, f } = i18n;
  if (!rows.length) return null;
  const withMember = new Set(rows.map((r) => r.created_by_name)).size > 1;
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{t("overview.recent")}</h2>
        <Link href="/transactions" className="text-xs font-semibold text-primary underline-offset-2 hover:underline">{t("overview.seeAll")}</Link>
      </div>
      <ul className="gap-x-10 xl:columns-2">
        {rows.map((r) => {
          const inflow = r.kind === "income" || r.kind === "refund";
          return (
            <li key={r.id} className="break-inside-avoid border-b border-line">
              <Link href={transactionEditHref(r, today) ?? `/transactions?donem=all&hesap=${r.account_id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface-alt">
                <span className="grid h-9 w-14 shrink-0 place-items-center rounded-lg bg-surface-alt text-xs font-semibold tabular-nums">{f.shortDate(r.occurred_on)}</span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{transactionTitle(r, t)}</span>
                  <span className="line-clamp-2 text-xs text-muted">{transactionNote(r, t, withMember)}</span>
                </span>
                <span className={`flex flex-col items-end text-sm font-semibold tabular-nums whitespace-nowrap ${inflow ? "text-primary" : r.kind === "expense" ? "" : "text-muted"}`}>
                  {inflow ? "+" : r.kind === "expense" ? "−" : ""}{f.money(r.amount_base)}
                  {r.currency !== "TRY" ? <span className="text-xs font-normal text-muted">{f.money(r.amount, r.currency)}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
