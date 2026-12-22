import { fetchCardDebts, fetchCards, fetchInstallments } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DeleteButton } from "@/components/delete-button";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { InstallmentForm } from "./installment-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.installments")} · Savoop` };
}

export default async function InstallmentsPage({ searchParams }: PageProps<"/[lang]/installments">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/installments" title={t("nav.installments")} eyebrow={t("installments.eyebrow")}>
      <Installments searchParams={searchParams} />
    </PageShell>
  );
}

async function Installments({ searchParams }: { searchParams: PageProps<"/[lang]/installments">["searchParams"] }) {
  const { edit } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const { t, f } = await getI18n();
  const today = todayISO();
  const [rows, cards, debts] = await Promise.all([fetchInstallments(supabase, budget.id, today), fetchCards(supabase, budget.id), fetchCardDebts(supabase, budget.id, today)]);
  const editing = rows.find((r) => r.id === edit) ?? null;
  const remaining = rows.reduce((s, r) => s + r.remaining_amount, 0);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">{t("installments.ongoing")}</h2>
          {remaining > 0 ? <span className="text-sm font-semibold tabular-nums">{t("installments.left", { amount: f.money(remaining) })}</span> : null}
        </div>
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{r.description}</span>
                    <span className="text-xs text-muted">
                      {r.card_name} · {r.paid_count}/{r.installment_count} · {t("recurring.perMonth", { amount: f.money(r.per_installment) })}
                      {r.next_due ? ` · ${t("recurring.next", { date: f.shortDate(r.next_due) })}` : ` · ${t("installments.finished")}`}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{f.money(r.remaining_amount)}</span>
                  <Link href={`?edit=${r.id}#duzenle`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 underline-offset-2 hover:underline text-primary">{t("common.edit")}</Link>
                  <DeleteButton kind="installment" id={r.id} name={r.description} tone="muted" />
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-alt" role="progressbar" aria-label={t("installments.progress", { name: r.description })}
                  aria-valuenow={r.paid_count} aria-valuemin={0} aria-valuemax={r.installment_count}>
                  <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(r.paid_count / Math.max(1, r.installment_count)) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("installments.empty")}</p>
        )}
      </section>
      {cards.length ? (
        <InstallmentForm key={editing?.id ?? "new"} editing={editing} budgetId={budget.id} today={today} debts={debts} cards={cards.map((c) => ({ id: c.id, name: c.name }))} />
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
          {t.rich("installments.needCard", { link: <Link key="l" href="/cards?yeni=1#duzenle" className="font-semibold text-primary underline-offset-2 hover:underline">{t("installments.needCardLink")}</Link> })}
        </p>
      )}
    </>
  );
}
