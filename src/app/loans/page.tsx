import { fetchAccounts, fetchLoans, loanKindLabel, loanSummary } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { LoanForm } from "./loan-form";

export const metadata: Metadata = { title: "Krediler · Savoop" };
const pct = (r: number) => `%${String(Math.round(r * 10000) / 100).replace(".", ",")}`;

export default function LoansPage({ searchParams }: PageProps<"/loans">) {
  return (
    <PageShell active="/loans" title="Krediler" eyebrow="İhtiyaç, taşıt ve konut kredileri">
      <Loans searchParams={searchParams} />
    </PageShell>
  );
}

async function Loans({ searchParams }: { searchParams: PageProps<"/loans">["searchParams"] }) {
  const { edit } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, accounts] = await Promise.all([fetchLoans(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today)]);
  const editing = rows.find((l) => l.id === edit) ?? null;
  const open = rows.filter((l) => !l.closed_on);
  const total = open.reduce((s, l) => s + loanSummary(l).remainingPrincipal * (l.fx_rate ?? 1), 0);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Krediler</h2>
          {open.length ? <span className="text-sm font-semibold tabular-nums">{money(total)} kalan anapara</span> : null}
        </div>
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
                        {[l.lender, loanKindLabel[l.kind]].filter(Boolean).join(" · ")}
                        {l.closed_on
                          ? ` · ${shortDate(l.closed_on)} kapatıldı`
                          : ` · ${l.paid_count}/${l.term_count} taksit · aylık ${money(l.payment, l.currency)} · faiz ${pct(s.rate)}${s.rateIsImplied ? " (taksitten)" : ""}${l.next_due ? ` · sıradaki ${shortDate(l.next_due)}` : ""}`}
                      </span>
                    </span>
                    {l.closed_on ? null : (
                      <span className="text-right">
                        <span className="block text-sm font-semibold tabular-nums">{money(s.remainingPrincipal, l.currency)}</span>
                        <span className="block text-xs text-muted">{s.remainingCount} taksit · {money(s.remainingPayments, l.currency)}</span>
                      </span>
                    )}
                    {l.closed_on ? null : <Link href={`/transfer?to=loan:${l.id}`} className="min-h-9 rounded-lg bg-primary-soft px-3 text-xs font-semibold leading-9 text-primary-strong hover:bg-primary hover:text-on-primary">Taksit öde</Link>}
                    <Link href={`?edit=${l.id}#duzenle`} className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">Düzenle</Link>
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
          <p className="text-sm text-muted">İhtiyaç, taşıt ya da konut kredini ekle; taksitler projeksiyona ve nakit akışına girer, kalan borcun görünür.</p>
        )}
      </section>
      <LoanForm key={editing?.id ?? "new"} budgetId={budget.id} today={today} accounts={accounts} editing={editing} />
    </>
  );
}
