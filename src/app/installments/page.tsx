import { fetchCards, fetchInstallments } from "@savoop/core";
import type { Metadata } from "next";

import { DeleteButton } from "@/components/delete-button";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { InstallmentForm } from "./installment-form";

export const metadata: Metadata = { title: "Taksitler · Savoop" };

export default function InstallmentsPage() {
  return (
    <PageShell active="/installments" title="Taksitler" eyebrow="Taksitli alışverişler ve kalan borç">
      <Installments />
    </PageShell>
  );
}

async function Installments() {
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, cards] = await Promise.all([fetchInstallments(supabase, budget.id, today), fetchCards(supabase, budget.id)]);
  const remaining = rows.reduce((s, r) => s + r.remaining_amount, 0);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Devam eden taksitler</h2>
          {remaining > 0 ? <span className="text-sm font-semibold tabular-nums">{money(remaining)} kaldı</span> : null}
        </div>
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{r.description}</span>
                    <span className="text-xs text-muted">
                      {r.card_name} · {r.paid_count}/{r.installment_count} · aylık {money(r.per_installment)}
                      {r.next_due ? ` · sıradaki ${shortDate(r.next_due)}` : " · bitti"}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{money(r.remaining_amount)}</span>
                  <DeleteButton kind="installment" id={r.id} name={r.description} tone="muted" />
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-alt" role="progressbar" aria-label={`${r.description} ilerleme`}
                  aria-valuenow={r.paid_count} aria-valuemin={0} aria-valuemax={r.installment_count}>
                  <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.paid_count / Math.max(1, r.installment_count)) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Taksitli alışverişlerini ekle; her taksit doğru ekstreye ve son ödeme gününe yazılır.</p>
        )}
      </section>
      {cards.length ? (
        <InstallmentForm budgetId={budget.id} today={today} cards={cards.map((c) => ({ id: c.id, name: c.name }))} />
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
          Taksit eklemek için önce <a href="/cards" className="font-semibold text-primary underline-offset-2 hover:underline">bir kart ekle</a>.
        </p>
      )}
    </>
  );
}
