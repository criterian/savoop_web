import { debtTotals, fetchAccounts, fetchArchivedDebts, fetchDebts } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { AccountMore } from "@/components/account-more";
import { ArchivedAccounts } from "@/components/archived-accounts";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { DebtForm } from "./debt-form";
import { DebtPayment } from "./debt-payment";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("debts.title")} · Savoop` };
}

export default async function DebtsPage({ searchParams }: PageProps<"/[lang]/debts">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/debts" title={t("debts.title")} eyebrow={t("debts.eyebrow")}>
      <Debts searchParams={searchParams} />
    </PageShell>
  );
}

async function Debts({ searchParams }: { searchParams: PageProps<"/[lang]/debts">["searchParams"] }) {
  const { edit } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const { t, f } = await getI18n();
  const today = todayISO();
  const [rows, accounts, archived] = await Promise.all([
    fetchDebts(supabase, budget.id), fetchAccounts(supabase, budget.id, today), fetchArchivedDebts(supabase, budget.id),
  ]);
  const editing = rows.find((d) => d.id === edit) ?? null;
  const totals = debtTotals(rows);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">{t("debts.records")}</h2>
          {rows.length ? (
            <span className="text-sm tabular-nums">
              <span className="font-semibold text-primary">{t("debts.receivableTotal", { amount: f.money(totals.receivable) })}</span>
              <span className="text-muted"> · </span>
              <span className="font-semibold text-accent-text">{t("debts.payableTotal", { amount: f.money(totals.payable) })}</span>
            </span>
          ) : null}
        </div>
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((d) => {
              const lent = d.direction === "lent";
              const done = d.remaining <= 0;
              return (
                <li key={d.id} className={`flex flex-wrap items-center gap-3 py-3 ${done ? "opacity-60" : ""}`}>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                      {d.person}
                      {d.exclude_from_stats ? <span className="rounded-md bg-surface-alt px-2 py-0.5 text-xs font-semibold text-muted">{t("accounts.statsExcluded")}</span> : null}
                    </span>
                    <span className="text-xs text-muted">
                      {lent ? t("debts.receivable") : t("debts.payable")} · {f.shortDate(d.issued_on)}
                      {done ? ` · ${t("debts.closed")}` : d.paid > 0 ? ` · ${t(lent ? "debts.received" : "cards.paidAmount", { amount: f.money(d.paid, d.currency) })}` : ""}
                      {!done && d.due_date ? ` · ${t("debts.due", { date: f.shortDate(d.due_date) })}` : ""}
                      {d.account_name ? ` · ${d.account_name}` : ""}
                      {d.note ? ` · ${d.note}` : ""}
                    </span>
                  </span>
                  <span className={`text-sm font-semibold tabular-nums ${lent ? "text-primary" : "text-accent-text"}`}>
                    {lent ? "+" : "−"}{f.money(done ? d.amount : d.remaining, d.currency)}
                  </span>
                  {/* dar ekranda düğmeler alt satıra iner */}
                  <span aria-hidden className="basis-full sm:hidden" />
                  {!done ? <DebtPayment debt={d} accounts={accounts} today={today} /> : null}
                  <Link href={`?edit=${d.id}#duzenle`} className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">{t("common.edit")}</Link>
                  <AccountMore kind="debt" id={d.id} name={d.person} excluded={!!d.exclude_from_stats} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("debts.empty")}</p>
        )}
      </section>
      <ArchivedAccounts debts rows={archived.map((d) => ({
        id: d.id, name: d.person,
        note: `${t(d.direction === "lent" ? "debts.receivable" : "debts.payable")} · ${d.remaining > 0 ? f.money(d.remaining, d.currency) : `${f.money(d.amount, d.currency)} · ${t("debts.closed")}`}`,
      }))} />
      <DebtForm key={editing?.id ?? "new"} budgetId={budget.id} today={today} accounts={accounts} editing={editing} />
    </>
  );
}
