import { dayOfMonth, fetchAccounts, fetchCards, fetchOccurrences, fetchRecurring, intervalLabel, monthlyEquivalent, occurrencePhaseLabel, recurringTypeLabel } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DeleteButton } from "@/components/delete-button";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { OccurrenceActions } from "./occurrence-actions";
import { RecurringForm } from "./recurring-form";

export const metadata: Metadata = { title: "Gelir ve ödemeler · Savoop" };

export default function RecurringPage({ searchParams }: PageProps<"/recurring">) {
  return (
    <PageShell active="/recurring" title="Gelir ve düzenli ödemeler" eyebrow="Her ay ya da birkaç ayda bir tekrar eden kalemler">
      <Recurring searchParams={searchParams} />
    </PageShell>
  );
}

async function Recurring({ searchParams }: { searchParams: PageProps<"/recurring">["searchParams"] }) {
  const { edit } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, cards, occurrences, accounts] = await Promise.all([
    fetchRecurring(supabase, budget.id, today), fetchCards(supabase, budget.id), fetchOccurrences(supabase, budget.id, today),
    fetchAccounts(supabase, budget.id, today),
  ]);
  const editing = rows.find((r) => r.id === edit) ?? null;
  return (
    <>
      {occurrences.length ? (
        <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Faturalar ve ödemeler · son 45 gün, önümüzdeki 35 gün</h2>
          <p className="text-xs text-muted">Gelen faturanın tutarını yaz ve kaydet; değişken faturalarda sonraki ayların tahmini buna göre güncellenir.</p>
          <ul className="flex flex-col divide-y divide-line">
            {occurrences.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-alt text-sm font-semibold">{Number(o.due_date.slice(8))}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className={`text-sm font-semibold ${o.phase === "skipped" ? "line-through opacity-60" : ""}`}>{o.name}</span>
                  <span className="text-xs text-muted">
                    <span className={`mr-1 rounded-md px-1.5 py-0.5 font-semibold ${
                      o.phase === "done" ? "bg-primary-soft text-primary-strong" : o.phase === "overdue" ? "bg-accent-soft text-accent-text" : "bg-surface-alt"}`}>
                      {occurrencePhaseLabel(o)}
                    </span>
                    {shortDate(o.due_date)}{o.account_name ? ` · ${o.account_name}` : ""}
                    {o.actual_amount == null && o.expected_amount != null ? ` · tahmin ${money(o.expected_amount)}` : ""}
                  </span>
                </span>
                <OccurrenceActions o={o} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{r.name}</span>
                  <span className="text-xs text-muted">
                    {recurringTypeLabel(r)} · {r.interval_months > 1 ? `${intervalLabel[r.interval_months].toLowerCase()}` : `her ayın ${dayOfMonth(r.day_of_month)}`}
                    {r.account_name ? ` · ${r.account_name}` : ""}
                    {r.on_card && r.charge_day ? ` · karttan ${dayOfMonth(r.charge_day)} çekilir` : ""}
                    {r.months_count ? ` · ${r.remaining} ${r.interval_months > 1 ? "kez" : "ay"} kaldı` : ""}
                    {r.interval_months > 1 && r.kind !== "income" ? ` · aylık karşılığı ${money(monthlyEquivalent(r.amount, r.interval_months))}` : ""}
                    {r.next_due ? ` · sıradaki ${shortDate(r.next_due)}` : ""}
                  </span>
                </span>
                <span className={`text-sm font-semibold tabular-nums ${r.kind === "income" ? "text-primary" : ""}`}>
                  {r.kind === "income" ? "+" : r.kind === "variable_expense" ? "~" : ""}
                  {money(r.next_amount ?? r.amount)}
                </span>
                <Link href={`?edit=${r.id}#duzenle`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 underline-offset-2 hover:underline text-primary">Düzenle</Link>
                <DeleteButton kind="recurring" id={r.id} name={r.name} tone="muted" />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Maaş, kira, aidat, telefon ya da elektrik gibi her ay tekrar eden kalemleri; kasko, MTV, emlak vergisi gibi yılda bir ya da birkaç kez ödenenleri ekle.</p>
        )}
      </section>
      <RecurringForm key={editing?.id ?? "new"} budgetId={budget.id} editing={editing} cards={cards} accounts={accounts} />
    </>
  );
}
