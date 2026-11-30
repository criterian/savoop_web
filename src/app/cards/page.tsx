import { dayOfMonth, fetchCards } from "@savoop/core";
import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money } from "@/lib/format";

import { CardForm } from "./card-form";
import { DeleteButton } from "@/components/delete-button";

export const metadata: Metadata = { title: "Kartlar · Savoop" };

export default function CardsPage() {
  return (
    <PageShell active="/cards" title="Kredi kartları">
      <Cards />
    </PageShell>
  );
}

const cardBg = ["bg-primary", "bg-hero", "bg-accent-text"];

async function Cards() {
  const { supabase, budget } = await requireBudget();
  const cards = await fetchCards(supabase, budget.id);
  return (
    <>
      {cards.length ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {cards.map((c, i) => (
            <li key={c.id} className={`flex flex-col gap-2 rounded-2xl p-5 text-white ${cardBg[i % cardBg.length]}`}>
              <div className="flex items-start justify-between gap-3">
                <span className="font-semibold">{c.name}</span>
                {c.last4 ? <span className="text-sm opacity-85">•••• {c.last4}</span> : null}
              </div>
              <span className="text-xs opacity-85">Limit</span>
              <span className="font-display text-3xl font-semibold tabular-nums">{c.credit_limit == null ? "—" : money(c.credit_limit)}</span>
              <span className="text-xs opacity-85">
                Son ödeme her ayın {dayOfMonth(c.due_day)} · kesim {c.statement_day ? dayOfMonth(c.statement_day) : "son ödemeden 10 gün önce"}
              </span>
              <DeleteButton kind="card" id={c.id} name={c.name} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
          Henüz kart yok. Kartını eklediğinde son ödeme ve kesim tarihleri otomatik hesaplanır.
        </p>
      )}
      <CardForm budgetId={budget.id} />
    </>
  );
}
