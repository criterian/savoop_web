import { dayOfMonth, fetchCards, fetchRecurring, recurringKindLabel } from "@savoop/core";
import type { Metadata } from "next";
import { connection } from "next/server";

import { DeleteButton } from "@/components/delete-button";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { RecurringForm } from "./recurring-form";

export const metadata: Metadata = { title: "Gelir ve ödemeler · Savoop" };

export default function RecurringPage() {
  return (
    <PageShell active="/recurring" title="Gelir ve düzenli ödemeler" eyebrow="Her ay tekrar eden kalemler">
      <Recurring />
    </PageShell>
  );
}

async function Recurring() {
  await connection();
  const { supabase, budget } = await requireBudget();
  const [rows, cards] = await Promise.all([fetchRecurring(supabase, budget.id, todayISO()), fetchCards(supabase, budget.id)]);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{r.name}</span>
                  <span className="text-xs text-muted">
                    {recurringKindLabel[r.kind]} · her ayın {dayOfMonth(r.day_of_month)}
                    {r.account_name ? ` · ${r.account_name}` : ""}
                    {r.months_count ? ` · ${r.remaining} ay kaldı` : ""}
                    {r.next_due ? ` · sıradaki ${shortDate(r.next_due)}` : ""}
                  </span>
                </span>
                <span className={`text-sm font-semibold tabular-nums ${r.kind === "income" ? "text-primary" : ""}`}>
                  {r.kind === "income" ? "+" : r.kind === "variable_expense" ? "~" : ""}
                  {money(r.next_amount ?? r.amount)}
                </span>
                <DeleteButton kind="recurring" id={r.id} name={r.name} tone="muted" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Maaş, kira, aidat, telefon ya da elektrik gibi her ay tekrar eden kalemleri ekle.</p>
        )}
      </section>
      <RecurringForm budgetId={budget.id} cards={cards.map((c) => ({ id: c.id, name: c.name }))} />
    </>
  );
}
