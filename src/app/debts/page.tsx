import { debtTotals, fetchAccounts, fetchDebts } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { DebtForm } from "./debt-form";
import { DebtPayment } from "./debt-payment";

export const metadata: Metadata = { title: "Borç ve alacaklar · Savoop" };

export default function DebtsPage({ searchParams }: PageProps<"/debts">) {
  return (
    <PageShell active="/debts" title="Borç ve alacaklar" eyebrow="Kişilere verilen ve kişilerden alınan">
      <Debts searchParams={searchParams} />
    </PageShell>
  );
}

async function Debts({ searchParams }: { searchParams: PageProps<"/debts">["searchParams"] }) {
  const { edit } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, accounts] = await Promise.all([fetchDebts(supabase, budget.id), fetchAccounts(supabase, budget.id, today)]);
  const editing = rows.find((d) => d.id === edit) ?? null;
  const totals = debtTotals(rows);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Kayıtlar</h2>
          {rows.length ? (
            <span className="text-sm tabular-nums">
              <span className="font-semibold text-primary">Alacak {money(totals.receivable)}</span>
              <span className="text-muted"> · </span>
              <span className="font-semibold text-accent-text">Borç {money(totals.payable)}</span>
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
                    <span className="text-sm font-semibold">{d.person}</span>
                    <span className="text-xs text-muted">
                      {lent ? "Alacak" : "Borç"} · {shortDate(d.issued_on)}
                      {done ? " · kapandı" : d.paid > 0 ? ` · ${money(d.paid, d.currency)} ${lent ? "alındı" : "ödendi"}` : ""}
                      {!done && d.due_date ? ` · vade ${shortDate(d.due_date)}` : ""}
                      {d.account_name ? ` · ${d.account_name}` : ""}
                      {d.note ? ` · ${d.note}` : ""}
                    </span>
                  </span>
                  <span className={`text-sm font-semibold tabular-nums ${lent ? "text-primary" : "text-accent-text"}`}>
                    {lent ? "+" : "−"}{money(done ? d.amount : d.remaining, d.currency)}
                  </span>
                  {!done ? <DebtPayment debt={d} accounts={accounts} today={today} /> : null}
                  <Link href={`?edit=${d.id}#duzenle`} className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">Düzenle</Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Birine verdiğin ya da birinden aldığın borcu ekle; vadesi gelince hatırlatılır, parça parça ödemeler işlenir.</p>
        )}
      </section>
      <DebtForm key={editing?.id ?? "new"} budgetId={budget.id} today={today} accounts={accounts} editing={editing} />
    </>
  );
}
