import { certaintyLabel, fetchAccounts, fetchCards, fetchPlanned, plannedTotals } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { PlannedActions } from "./planned-actions";
import { PlannedForm } from "./planned-form";

export const metadata: Metadata = { title: "Planlı ve muhtemel · Savoop" };

export default function PlannedPage({ searchParams }: PageProps<"/planned">) {
  return (
    <PageShell active="/planned" title="Planlı ve muhtemel" eyebrow="Tek seferlik giderler ve düzensiz gelirler">
      <Planned searchParams={searchParams} />
    </PageShell>
  );
}

async function Planned({ searchParams }: { searchParams: PageProps<"/planned">["searchParams"] }) {
  const { edit } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, accounts, cards] = await Promise.all([
    fetchPlanned(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today), fetchCards(supabase, budget.id),
  ]);
  const editing = rows.find((r) => r.id === edit && !r.transaction_id) ?? null;
  const t = plannedTotals(rows);
  const open = rows.filter((r) => !r.transaction_id);
  const done = rows.filter((r) => r.transaction_id);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Önümüzde</h2>
          {open.length ? (
            <span className="text-sm tabular-nums">
              <span className="font-semibold text-accent-text">Gider {money(t.expectedExpense)}</span>
              {t.expectedIncome ? <><span className="text-muted"> · </span><span className="font-semibold text-primary">Gelir {money(t.expectedIncome)}</span></> : null}
              {t.possibleExpense || t.possibleIncome ? (
                <span className="text-muted"> · belki {t.possibleExpense ? `−${money(t.possibleExpense)}` : ""}{t.possibleExpense && t.possibleIncome ? " / " : ""}{t.possibleIncome ? `+${money(t.possibleIncome)}` : ""}</span>
              ) : null}
            </span>
          ) : null}
        </div>
        {open.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {open.map((r) => {
              const income = r.kind === "income";
              const late = r.due_date < today;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{r.name}</span>
                    <span className="text-xs text-muted">
                      <span className={`mr-1 rounded-md px-1.5 py-0.5 font-semibold ${r.certainty === "possible" ? "bg-surface-alt" : late ? "bg-accent-soft text-accent-text" : "bg-primary-soft text-primary-strong"}`}>
                        {late ? "Tarihi geçti" : certaintyLabel[r.certainty]}
                      </span>
                      {shortDate(r.due_date)}{r.account_name ? ` · ${r.account_name}` : ""}{r.note ? ` · ${r.note}` : ""}
                    </span>
                  </span>
                  <span className={`text-sm font-semibold tabular-nums ${income ? "text-primary" : ""} ${r.certainty === "possible" ? "opacity-70" : ""}`}>
                    {income ? "+" : "−"}{money(r.amount)}
                  </span>
                  <PlannedActions item={r} today={today} />
                  <Link href={`?edit=${r.id}#duzenle`} className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">Düzenle</Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            Kombi bakımı, tatil, okul kaydı gibi tek seferlik giderleri ya da prim, ikramiye, serbest iş gibi düzensiz gelirleri ekle.
            &ldquo;Bekleniyor&rdquo; olanlar projeksiyona ve nakit akışına girer; &ldquo;belki&rdquo; olanlar ayrıca gösterilir.
          </p>
        )}
      </section>
      {done.length ? (
        <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Gerçekleşenler · son 60 gün</h2>
          <ul className="flex flex-col divide-y divide-line">
            {done.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3 opacity-80">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{r.name}</span>
                  <span className="text-xs text-muted">
                    {r.done_on ? shortDate(r.done_on) : ""} · planlanan {money(r.amount)}{r.account_name ? ` · ${r.account_name}` : ""}
                  </span>
                </span>
                <span className={`text-sm font-semibold tabular-nums ${r.kind === "income" ? "text-primary" : ""}`}>
                  {r.kind === "income" ? "+" : "−"}{money(r.done_amount ?? r.amount)}
                </span>
                <PlannedActions item={r} today={today} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <PlannedForm key={editing?.id ?? "new"} budgetId={budget.id} accounts={accounts} cards={cards} editing={editing} />
    </>
  );
}
