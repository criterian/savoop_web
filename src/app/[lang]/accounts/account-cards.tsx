import { accountKindKey, bankBadge, type AccountRow, type Bank, type I18n } from "@savoop/core";
import Link from "next/link";

import { AccountMore } from "@/components/account-more";
import { BankBadge } from "@/components/bank-badge";
import { cardFace, faceButton, FaceTag } from "@/components/card-face";

import { IbanActions } from "./iban-actions";

/** Hesaplar, kredi kartlarıyla aynı kart görünümünde */
export function AccountCards({ rows, banks, i18n: { t, f } }: { rows: AccountRow[]; banks: Bank[]; i18n: I18n }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {rows.map((a, i) => (
        <li key={a.id} className={`flex flex-col gap-2 rounded-2xl p-5 text-white ${cardFace(i)}`}>
          <div className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2.5">
              <BankBadge badge={bankBadge(banks, a.kind === "bank" ? a : { name: a.name })} size={32} ring />
              <span className="font-semibold">{a.name}</span>
            </span>
            {a.exclude_from_stats ? <FaceTag>{t("accounts.statsExcluded")}</FaceTag> : null}
          </div>
          <span className="flex flex-col">
            <span className="text-xs opacity-85">{t("common.balance")}</span>
            <span className="font-display text-3xl font-semibold tabular-nums">{f.money(a.balance, a.currency)}</span>
            {a.currency !== "TRY" && a.balance_base != null ? <span className="text-xs opacity-85 tabular-nums">≈ {f.money(a.balance_base)}</span> : null}
          </span>
          {a.balance < 0 ? <FaceTag>{t("accounts.overdraftInUse")}</FaceTag> : null}
          {a.overdraft_limit > 0 ? (
            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-white/10 px-3 py-2 tabular-nums">
              <div>
                <dt className="text-xs opacity-85">{t("accounts.overdraft")}</dt>
                <dd className="font-semibold">{f.money(a.overdraft_limit, a.currency)}</dd>
              </div>
              <div>
                <dt className="text-xs opacity-85">{t("accounts.usable")}</dt>
                <dd className="font-semibold">{f.money(a.balance + a.overdraft_limit, a.currency)}</dd>
              </div>
            </dl>
          ) : null}
          <span className="text-xs opacity-85">
            {[
              t(accountKindKey[a.kind]),
              a.currency !== "TRY" ? a.currency : null,
              a.overdraft_due_day ? t("accounts.overdraftDueShort", { day: f.number(a.overdraft_due_day) }) : null,
              a.is_default ? t("accounts.default") : null,
              a.balance_checked_on ? t("accounts.updatedOn", { date: f.shortDate(a.balance_checked_on) }) : null,
            ].filter(Boolean).join(" · ")}
          </span>
          <IbanActions account={a} />
          <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
            <Link href={`/transactions?donem=all&hesap=${a.id}`} aria-label={`${a.name}: ${t("nav.group.moves")}`} className={faceButton}>{t("nav.group.moves")}</Link>
            <Link href={`?edit=${a.id}`} scroll={false} className={faceButton}>{t("common.edit")}</Link>
            <AccountMore id={a.id} name={a.name} excluded={!!a.exclude_from_stats} />
          </span>
        </li>
      ))}
    </ul>
  );
}
