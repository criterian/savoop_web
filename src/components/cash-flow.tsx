import Link from "next/link";
import { cashFlowAlert, type CashAlert, type CashFlowRow, type I18n } from "@savoop/core";

import { getI18n } from "@/i18n/server";

export function alertText(a: CashAlert, limit: number, { t, f }: Pick<I18n, "t" | "f">): string | null {
  if (a.level === "ok" || !a.minDay) return null;
  const p = { when: f.shortDate(a.firstNegativeDay ?? a.minDay), min: f.money(a.minBalance), minDay: f.shortDate(a.minDay), limit: f.money(limit) };
  if (a.level === "over_limit") return t("cashFlow.alertOverLimit", p);
  return t(limit > 0 ? "cashFlow.alertOverdraft" : "cashFlow.alertNegative", p);
}

export function computeAlert(rows: CashFlowRow[], balance: number, limit: number) {
  const start = rows.length ? rows[0].balance - rows[0].amount : balance;
  return cashFlowAlert(rows, start, limit);
}

/** Özet: hesaplardaki toplam ve eksiye düşme uyarısı */
export async function CashSummary({ rows, balance, limit, days }: { rows: CashFlowRow[]; balance: number; limit: number; days: number }) {
  const i18n = await getI18n();
  const { t, f } = i18n;
  const alert = computeAlert(rows, balance, limit);
  const text = alertText(alert, limit, i18n);
  return (
    <section className={`flex flex-col gap-2 rounded-2xl border bg-surface p-5 ${text ? "border-accent" : "border-line"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{t("cashFlow.inAccounts")}</h2>
        <Link href="/accounts" className={`font-display text-xl font-semibold tabular-nums ${balance < 0 ? "text-accent-text" : ""}`}>{f.money(balance)}</Link>
      </div>
      {text ? (
        <p role="alert" className="text-sm text-accent-text">{text}</p>
      ) : (
        <p className="text-sm text-muted">
          {alert.minDay
            ? t("cashFlow.safeWithMin", { count: days, min: f.money(alert.minBalance), minDay: f.shortDate(alert.minDay) })
            : t("cashFlow.safe", { count: days })}
        </p>
      )}
    </section>
  );
}

/** Projeksiyon / Hesaplar: gün gün nakit akışı */
export async function CashFlowTable({ rows, balance, limit, days }: { rows: CashFlowRow[]; balance: number; limit: number; days: number }) {
  const i18n = await getI18n();
  const { t, f } = i18n;
  const text = alertText(computeAlert(rows, balance, limit), limit, i18n);
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">{t("cashFlow.tableTitle", { count: days })}</h2>
        <p className="text-xs text-muted">{t("cashFlow.tableHint")}</p>
        {text ? <p role="alert" className="text-sm text-accent-text">{text}</p> : null}
      </div>
      <table className="w-full text-sm">
        <thead className="text-start text-xs text-muted">
          <tr>
            <th className="py-1 text-start font-medium">{t("cashFlow.day")}</th>
            <th className="py-1 text-start font-medium">{t("cashFlow.item")}</th>
            <th className="py-1 text-end font-medium">{t("common.amount")}</th>
            <th className="py-1 text-end font-medium">{t("common.balance")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          <tr>
            <td className="py-2 text-muted">{t("common.today")}</td>
            <td className="py-2 text-muted">{t("cashFlow.currentTotal")}</td>
            <td />
            <td className={`py-2 text-end font-semibold tabular-nums ${balance < 0 ? "text-accent-text" : ""}`}>{f.money(balance)}</td>
          </tr>
          {rows.map((r, i) => (
            <tr key={`${r.day}-${r.title}-${i}`}>
              <td className="py-2 whitespace-nowrap text-muted">{f.shortDate(r.day)}</td>
              <td className="py-2">{r.title}</td>
              <td className={`py-2 text-end tabular-nums ${r.amount > 0 ? "text-primary" : ""}`}>{r.amount > 0 ? "+" : "−"}{f.money(Math.abs(r.amount))}</td>
              <td className={`py-2 text-end font-semibold tabular-nums ${r.balance < 0 ? "text-accent-text" : ""}`}>{f.money(r.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length ? <p className="text-sm text-muted">{t("cashFlow.empty")}</p> : null}
    </section>
  );
}
