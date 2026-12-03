import { dayOfMonth, fetchAccounts, fetchCards, fetchStatements, shiftNote, statementPhaseLabel } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DefHead, MovementHint } from "@/components/def-head";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { CardForm } from "./card-form";
import { StatementActions } from "./statement-actions";
import { DeleteButton } from "@/components/delete-button";

export const metadata: Metadata = { title: "Kartlar · Savoop" };

export default function CardsPage({ searchParams }: PageProps<"/cards">) {
  return (
    <PageShell active="/cards" title="Kredi kartları">
      <Cards searchParams={searchParams} />
    </PageShell>
  );
}

const cardBg = ["bg-teal", "bg-deep-teal", "bg-ember-deep"];

async function Cards({ searchParams }: { searchParams: PageProps<"/cards">["searchParams"] }) {
  const { edit, yeni } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [cards, statements, accounts] = await Promise.all([
    fetchCards(supabase, budget.id), fetchStatements(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today),
  ]);
  const editing = cards.find((c) => c.id === edit) ?? null;
  return (
    <>
      <section className="rounded-2xl border border-line bg-surface p-5">
        <DefHead title="Kredi kartları" addLabel="Kart" addHref="?yeni=1#duzenle"
          meta={cards.length ? `${cards.length} kart` : "Kartını eklediğinde son ödeme ve kesim tarihleri otomatik hesaplanır."} />
      </section>
      {editing || yeni ? <CardForm key={editing?.id ?? "new"} budgetId={budget.id} editing={editing} /> : null}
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
              <span className="flex gap-1">
                <Link href={`/transfer?to=card:${c.id}`} className="min-h-9 self-start rounded-lg bg-white/15 px-3 text-xs font-semibold leading-9 text-white hover:bg-white/25">Borç öde</Link>
                <Link href={`?edit=${c.id}#duzenle`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 underline-offset-2 hover:underline text-white/85">Düzenle</Link>
                <DeleteButton kind="card" id={c.id} name={c.name} />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {cards.length ? (
        <div className="mt-2 flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">Kart hareketleri</span>
          <MovementHint>Kartla harcama, taksitli alışveriş ve kart borcu ödemesi sağ alttaki + düğmesinden eklenir.</MovementHint>
        </div>
      ) : null}
      {statements.length ? (
        <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Ekstreler</h2>
          <ul className="flex flex-col divide-y divide-line">
            {statements.map((st) => (
              <li key={st.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-sm font-semibold">{st.card_name}</span>
                  <span className="text-xs text-muted">
                    Kesim {shortDate(st.statement_date)} · son ödeme{" "}
                    {st.original_due_date !== st.due_date ? shiftNote(st.original_due_date, st.due_date) : shortDate(st.due_date)}
                    {st.paid > 0 && st.phase !== "paid" ? ` · ${money(st.paid)} ödendi` : ""}
                  </span>
                  <span className={`self-start rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                    st.phase === "paid" ? "bg-primary-soft text-primary-strong" : st.phase === "overdue" ? "bg-accent-soft text-accent-text" : "bg-surface-alt text-muted"}`}>
                    {statementPhaseLabel[st.phase]}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-semibold tabular-nums">{money(st.phase === "paid" ? st.total : st.remaining)}</span>
                  {st.phase !== "paid" ? (
                    <span className="block text-xs text-muted tabular-nums">
                      {st.paid >= st.min_payment ? "asgari karşılandı" : `asgari ${money(st.min_payment)}`}
                    </span>
                  ) : null}
                </span>
                <StatementActions s={st} today={today} accounts={accounts} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
