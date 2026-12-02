import {
  budgetPeriod, entryKindLabel, entryTotals, fetchAccounts, fetchCards, fetchExpenseCategories, fetchIncomeCategories, fetchTransactions,
} from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DeleteButton } from "@/components/delete-button";
import { PageShell } from "@/components/page-shell";
import { getAccount } from "@/lib/account";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { ExpenseForm } from "./expense-form";
import { RefundForm } from "./refund-form";

export const metadata: Metadata = { title: "Hesap hareketleri · Savoop" };

export default function SpendingPage({ searchParams }: PageProps<"/spending">) {
  return (
    <PageShell active="/spending" title="Hesap hareketleri" eyebrow="Bu dönemin harcama ve gelirleri">
      <Spending searchParams={searchParams} />
    </PageShell>
  );
}

async function Spending({ searchParams }: { searchParams: PageProps<"/spending">["searchParams"] }) {
  const { edit, tur, iade, gun } = await searchParams;
  const [{ supabase, budget }, me] = await Promise.all([requireBudget(), getAccount()]);
  const today = todayISO();
  const { start, end } = budgetPeriod(budget.period_start_day, today);
  const [rows, cards, categories, incomeCategories, accounts] = await Promise.all([
    fetchTransactions(supabase, budget.id, start, end),
    fetchCards(supabase, budget.id),
    fetchExpenseCategories(supabase, budget.id),
    fetchIncomeCategories(supabase, budget.id),
    fetchAccounts(supabase, budget.id, today),
  ]);
  // İşlemler sayfasından bu dönemin dışındaki bir kayıt düzenlenmeye gelebilir: o günün kayıtlarından bulunur
  const otherDay = edit && !rows.some((r) => r.id === edit) && typeof gun === "string" && /^\d{4}-\d{2}-\d{2}$/.test(gun)
    ? await fetchTransactions(supabase, budget.id, gun as typeof start, gun as typeof start) : [];
  const editing = rows.find((r) => r.id === edit) ?? otherDay.find((r) => r.id === edit) ?? null;
  const refunding = rows.find((r) => r.id === iade && r.kind === "expense" && r.refundable > 0) ?? null;
  const totals = entryTotals(rows);
  const initialKind = tur === "gelir" ? "income" : "expense";
  return (
    <>
      {refunding ? <RefundForm key={refunding.id} expense={refunding} today={today} /> : null}
      <ExpenseForm key={editing?.id ?? `new-${initialKind}`} editing={editing} initialKind={initialKind} isPro={me.isPro} budgetId={budget.id} today={today}
        cards={cards} accounts={accounts} categories={categories} incomeCategories={incomeCategories} />
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">{shortDate(start)} – {shortDate(end)}</h2>
          {rows.length ? <span className="text-sm font-semibold tabular-nums">harcama {money(totals.spent)}</span> : null}
        </div>
        {totals.income ? <span className="text-right text-xs text-primary tabular-nums">tek seferlik gelir +{money(totals.income)}</span> : null}
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{r.description ?? r.category ?? entryKindLabel[r.kind as keyof typeof entryKindLabel]}</span>
                  <span className="text-xs text-muted">
                    {shortDate(r.occurred_on)}{r.occurred_time ? ` ${r.occurred_time}` : ""} · {r.description && r.category ? `${r.category} · ` : ""}{r.account}
                  </span>
                  {r.kind === "expense" && r.refunded ? (
                    <span className="text-xs text-primary">{r.refundable <= 0 ? "Tamamen iade edildi" : `${money(r.refunded, r.currency)} iade edildi`}</span>
                  ) : null}
                </span>
                <span className={`text-sm font-semibold tabular-nums ${r.kind === "expense" ? "" : "text-primary"}`}>
                  {r.kind === "expense" ? "−" : "+"}{money(r.amount)}
                  {r.currency !== "TRY" ? <span className="block text-xs font-normal text-muted">{money(r.original_amount, r.currency)}</span> : null}
                </span>
                {r.kind === "expense" && r.refundable > 0 ? (
                  <Link href={`?iade=${r.id}#iade`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">İade al</Link>
                ) : null}
                <Link href={`?edit=${r.id}#duzenle`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 underline-offset-2 hover:underline text-primary">Düzenle</Link>
                <DeleteButton kind="transaction" id={r.id} name={r.description ?? r.category ?? entryKindLabel[r.kind as keyof typeof entryKindLabel]} tone="muted" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Bu dönem henüz harcama ya da gelir yok. Harcama girdikçe her kategori için son 3 dönemin ortalaması tahmin olur.</p>
        )}
      </section>
    </>
  );
}
