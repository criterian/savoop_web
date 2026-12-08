import { budgetPeriod, fetchCategoryEstimates } from "@savoop/core";
import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.budget")} · Savoop` };
}

export default async function BudgetPage() {
  const { t } = await getI18n();
  return (
    <PageShell active="/budget" title={t("nav.budget")} eyebrow={t("budget.eyebrow")}>
      <Estimates />
    </PageShell>
  );
}

async function Estimates() {
  const { supabase, budget } = await requireBudget();
  const { t, f } = await getI18n();
  const { start, end } = budgetPeriod(budget.period_start_day, todayISO());
  const rows = await fetchCategoryEstimates(supabase, budget.id, start, end);
  const total = rows.reduce((s, r) => s + r.estimate, 0);
  const spent = rows.reduce((s, r) => s + r.spent, 0);
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{f.shortDate(start)} – {f.shortDate(end)}</h2>
        <span className="text-sm tabular-nums"><span className="font-semibold">{f.money(spent)}</span> <span className="text-muted">/ {t("budget.estimateOf", { amount: f.money(total) })}</span></span>
      </div>
      {total === 0 ? (
        <p className="text-sm text-muted">
          {spent > 0 ? t("budget.emptyAfterFirst") : t("budget.empty")} {t("budget.addHint")}
        </p>
      ) : null}
      <ul className="flex flex-col gap-4">
        {rows.map((c) => {
          const over = c.spent > c.estimate && c.estimate > 0;
          const pct = c.estimate ? Math.min(c.spent / c.estimate, 1) : c.spent > 0 ? 1 : 0;
          return (
            <li key={c.id} className="flex flex-col gap-1.5">
              <div className="flex justify-between gap-3 text-sm">
                <span className="font-semibold">{c.name}</span>
                <span className="tabular-nums">{f.money(c.spent)} <span className="text-muted">/ {f.money(c.estimate)}</span></span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-alt">
                <div className={`h-2 rounded-full ${over ? "bg-accent" : "bg-primary"}`} style={{ width: `${pct * 100}%` }} />
              </div>
              {over ? <span className="text-xs text-accent-text">{t("budget.over", { amount: f.money(c.spent - c.estimate) })}</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
