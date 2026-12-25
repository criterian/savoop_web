import {
  budgetPeriod, entryKindKey, entryTotals, fetchAccounts, fetchCards, fetchExpenseCategories, fetchIncomeCategories, fetchOccurrences,
  fetchTransactions, periodMovements, recurringKindKey,
} from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DeleteButton } from "@/components/delete-button";
import { PageShell } from "@/components/page-shell";
import { getAccount } from "@/lib/account";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { ExpenseForm } from "./expense-form";
import { RefundForm } from "./refund-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.spending")} · Savoop` };
}

export default async function SpendingPage({ searchParams }: PageProps<"/[lang]/spending">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/spending" title={t("nav.spending")} eyebrow={t("spending.eyebrow")}>
      <Spending searchParams={searchParams} />
    </PageShell>
  );
}

async function Spending({ searchParams }: { searchParams: PageProps<"/[lang]/spending">["searchParams"] }) {
  const { edit, tur, iade, gun } = await searchParams;
  const [{ supabase, budget }, me] = await Promise.all([requireBudget(), getAccount()]);
  const { t, f } = await getI18n();
  const kindName = (k: string) => t(entryKindKey[k as keyof typeof entryKindKey]);
  const today = todayISO();
  const { start, end } = budgetPeriod(budget.period_start_day, today);
  const [rows, cards, categories, incomeCategories, accounts, occurrences] = await Promise.all([
    fetchTransactions(supabase, budget.id, start, end),
    fetchCards(supabase, budget.id),
    fetchExpenseCategories(supabase, budget.id),
    fetchIncomeCategories(supabase, budget.id),
    fetchAccounts(supabase, budget.id, today),
    fetchOccurrences(supabase, budget.id, today),
  ]);
  // İşlemler sayfasından bu dönemin dışındaki bir kayıt düzenlenmeye gelebilir: o günün kayıtlarından bulunur
  const otherDay = edit && !rows.some((r) => r.id === edit) && typeof gun === "string" && /^\d{4}-\d{2}-\d{2}$/.test(gun)
    ? await fetchTransactions(supabase, budget.id, gun as typeof start, gun as typeof start) : [];
  const editing = rows.find((r) => r.id === edit) ?? otherDay.find((r) => r.id === edit) ?? null;
  const refunding = rows.find((r) => r.id === iade && r.kind === "expense" && r.refundable > 0) ?? null;
  const movements = periodMovements(rows, occurrences, start, end);
  const defaultName = accounts.find((a) => a.is_default)?.name ?? "";
  const excluded = new Set([...accounts, ...cards].filter((a) => a.exclude_from_stats).map((a) => a.name));
  const totals = entryTotals(movements.map((m) => (m.type === "entry" ? m.row : { ...m, excluded: excluded.has(m.row.account_name ?? defaultName) })));
  const initialKind = tur === "gelir" ? "income" : "expense";
  return (
    <>
      {refunding ? <RefundForm key={refunding.id} expense={refunding} today={today} /> : null}
      <ExpenseForm key={editing?.id ?? `new-${initialKind}`} editing={editing} initialKind={initialKind} isPro={me.isPro} budgetId={budget.id} today={today}
        cards={cards} accounts={accounts} categories={categories} incomeCategories={incomeCategories} />
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">{f.shortDate(start)} – {f.shortDate(end)}</h2>
          {totals.spent ? <span className="text-sm font-semibold tabular-nums">{t("spending.spent", { amount: f.money(totals.spent) })}</span> : null}
        </div>
        {totals.income ? <span className="text-end text-xs text-primary tabular-nums">{t("recurring.kind.income")} +{f.money(totals.income)}</span> : null}
        {movements.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {movements.map((m) => {
              if (m.type === "recurring") return (
                <li key={m.row.id} className="flex items-center gap-3 py-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{m.row.name}</span>
                    <span className="text-xs text-muted">{[f.shortDate(m.date), t(recurringKindKey[m.row.kind]), m.row.account_name].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className={`text-sm font-semibold tabular-nums ${m.kind === "expense" ? "" : "text-primary"}`}>{m.kind === "expense" ? "−" : "+"}{f.money(m.amount)}</span>
                  <Link href={`${m.kind === "income" ? "/income" : "/recurring"}?g=hareket`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">{t("common.edit")}</Link>
                </li>
              );
              const r = m.row;
              return (
              <li key={r.id} className="flex items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{r.description ?? r.category ?? kindName(r.kind)}</span>
                  <span className="text-xs text-muted">
                    {f.shortDate(r.occurred_on)}{r.occurred_time ? ` ${r.occurred_time}` : ""} · {r.description && r.category ? `${r.category} · ` : ""}{r.account}
                  </span>
                  {r.kind === "expense" && r.refunded ? (
                    <span className="text-xs text-primary">{r.refundable <= 0 ? t("spending.fullyRefunded") : t("spending.refunded", { amount: f.money(r.refunded, r.currency) })}</span>
                  ) : null}
                </span>
                <span className={`text-sm font-semibold tabular-nums ${r.kind === "expense" ? "" : "text-primary"}`}>
                  {r.kind === "expense" ? "−" : "+"}{f.money(r.amount)}
                  {r.currency !== "TRY" ? <span className="block text-xs font-normal text-muted">{f.money(r.original_amount, r.currency)}</span> : null}
                </span>
                {r.kind === "expense" && r.refundable > 0 ? (
                  <Link href={`?iade=${r.id}#iade`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">{t("spending.refund")}</Link>
                ) : null}
                <Link href={`?edit=${r.id}#duzenle`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 underline-offset-2 hover:underline text-primary">{t("common.edit")}</Link>
                <DeleteButton kind="transaction" id={r.id} name={r.description ?? r.category ?? kindName(r.kind)} tone="muted" />
              </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("spending.empty")}</p>
        )}
      </section>
    </>
  );
}
