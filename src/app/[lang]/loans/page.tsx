import { fetchAccounts, fetchLoans, loanKindKey, loanSummary } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DefHead } from "@/components/def-head";
import { FormDrawer } from "@/components/form-drawer";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { LoanForm } from "./loan-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.loans")} · Savoop` };
}

export default async function LoansPage({ searchParams }: PageProps<"/[lang]/loans">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/loans" title={t("nav.loans")} eyebrow={t("loans.eyebrow")}>
      <Loans searchParams={searchParams} />
    </PageShell>
  );
}

async function Loans({ searchParams }: { searchParams: PageProps<"/[lang]/loans">["searchParams"] }) {
  const { edit, yeni } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const { t, f } = await getI18n();
  const today = todayISO();
  const [rows, accounts] = await Promise.all([fetchLoans(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today)]);
  const editing = rows.find((l) => l.id === edit) ?? null;
  const open = rows.filter((l) => !l.closed_on);
  const total = open.reduce((s, l) => s + loanSummary(l).remainingPrincipal * (l.fx_rate ?? 1), 0);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <DefHead title={t("nav.loans")} addLabel={t("loans.add")} addHref="?yeni=1" meta={open.length ? t("loans.remainingPrincipal", { amount: f.money(total) }) : null} />
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((l) => {
              const s = loanSummary(l);
              return (
                <li key={l.id} className={`flex flex-col gap-2 py-3 ${l.closed_on ? "opacity-60" : ""}`}>
                  <div className="flex items-center gap-3">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold">{l.name}</span>
                      <span className="text-xs text-muted">
                        {[l.lender, t(loanKindKey[l.kind])].filter(Boolean).join(" · ")}
                        {l.closed_on
                          ? ` · ${t("loans.closedOn", { date: f.shortDate(l.closed_on) })}`
                          : ` · ${t("loans.paidOf", { paid: l.paid_count, total: l.term_count })} · ${t("recurring.perMonth", { amount: f.money(s.nextPayment ?? l.payment, l.currency) })} · ${t(s.rateIsImplied ? "loans.rateImplied" : "loans.rate", { rate: f.percent(s.rate, 2) })}${l.next_due ? ` · ${t("recurring.next", { date: f.shortDate(l.next_due) })}` : ""}`}
                      </span>
                    </span>
                    {l.closed_on ? null : (
                      <span className="text-end">
                        <span className="block text-sm font-semibold tabular-nums">{f.money(s.remainingPrincipal, l.currency)}</span>
                        <span className="block text-xs text-muted">{t("loans.remainingCount", { count: s.remainingCount })} · {f.money(s.remainingPayments, l.currency)}</span>
                      </span>
                    )}
                    {l.closed_on ? null : <Link href={`/transfer?to=loan:${l.id}`} className="min-h-9 rounded-lg bg-primary-soft px-3 text-xs font-semibold leading-9 text-primary-strong hover:bg-primary hover:text-on-primary">{t("loans.payInstallment")}</Link>}
                    <Link href={`?edit=${l.id}`} className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">{t("common.edit")}</Link>
                  </div>
                  {l.closed_on ? null : (
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-alt">
                      <div className="h-1.5 rounded-full bg-primary" style={{ width: `${s.progress * 100}%` }} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("loans.empty")}</p>
        )}
      </section>
      {editing || yeni ? (
        <FormDrawer closeHref="/loans" label={editing ? t("common.editTitle", { name: editing.name }) : t("loans.addTitle")}>
          <LoanForm key={editing?.id ?? "new"} budgetId={budget.id} today={today} accounts={accounts} editing={editing} />
        </FormDrawer>
      ) : null}
    </>
  );
}
