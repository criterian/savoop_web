import { partyBalanceKey, partyLineKey, partyLineNote, partyStatement, type I18n, type PartyRow, type TransactionListRow } from "@savoop/core";
import Link from "next/link";

import { transactionEditHref } from "@/lib/transaction-link";

import { RemoveButton } from "../transactions/remove-button";

const signed = (v: number, money: (n: number) => string) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${money(Math.abs(v))}`;

/** Cari ekstresi: hareketler yeniden eskiye, her birinden sonraki bakiyeyle; en altta açılış bakiyesi */
export function PartyLedger({ party, rows, today, i18n: { t, f } }: { party: PartyRow; rows: TransactionListRow[]; today: string; i18n: I18n }) {
  const lines = partyStatement(rows, party.id, party.balance, today);
  const money = (n: number) => f.money(n, party.currency);
  const tint = (v: number) => (v > 0 ? "text-primary" : v < 0 ? "text-accent-text" : "");
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col">
          <h2 className="text-sm font-semibold">{party.name}</h2>
          <span className="text-xs text-muted">{t(partyBalanceKey(party.balance))}</span>
          <span className={`font-display text-3xl font-semibold tabular-nums ${tint(party.balance)}`}>{money(Math.abs(party.balance))}</span>
        </div>
        <Link href={`?cari=${party.id}&hareket=1`} scroll={false}
          className="flex min-h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong">
          <svg aria-hidden viewBox="0 0 24 24" className="size-3.5"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
          {t("parties.entry")}
        </Link>
      </div>
      {lines.length || party.opening_balance ? (
        <ul className="flex flex-col divide-y divide-line border-t border-line">
          {lines.map(({ row, delta, after }) => (
            <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold">{t(partyLineKey(row, party.id))}</span>
                <span className="break-words text-xs text-muted">{[f.shortDate(row.occurred_on), partyLineNote(row, party.id)].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="flex flex-col items-end tabular-nums">
                <span className={`text-sm font-semibold ${tint(delta)}`}>{signed(delta, money)}</span>
                <span className="text-xs text-muted">{t("parties.running", { amount: signed(after, money) })}</span>
              </span>
              <span className="flex basis-full justify-end sm:basis-auto">
                <Link href={transactionEditHref(row, { donem: "all", hesap: party.id })} aria-label={`${t(partyLineKey(row, party.id))}: ${t("common.edit")}`}
                  className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">{t("common.edit")}</Link>
                <RemoveButton row={row} />
              </span>
            </li>
          ))}
          {party.opening_balance ? (
            <li className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="text-muted">{t("parties.openingRow")}</span>
              <span className={`font-semibold tabular-nums ${tint(party.opening_balance)}`}>{signed(party.opening_balance, money)}</span>
            </li>
          ) : null}
        </ul>
      ) : <p className="text-sm text-muted">{t("parties.none")}</p>}
    </section>
  );
}
