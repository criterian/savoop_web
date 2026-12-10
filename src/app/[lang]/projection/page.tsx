import { fetchCashFlow, fetchLiquidity, fetchProjection, projectionLoad, seriesColors } from "@savoop/core";
import type { Metadata } from "next";

import { CashFlowTable } from "@/components/cash-flow";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.projection")} · Savoop` };
}

export default async function ProjectionPage() {
  const { t } = await getI18n();
  return (
    <PageShell active="/projection" title={t("projection.title")} eyebrow={t("projection.eyebrow")}>
      <Projection />
    </PageShell>
  );
}

const parts = [
  { key: "fixed", label: "overview.seg.fixed", color: seriesColors.fixed },
  { key: "variable", label: "overview.seg.bills", color: seriesColors.bills },
  { key: "installments", label: "nav.installments", color: seriesColors.installments },
  { key: "card_debt", label: "overview.seg.cardDebt", color: seriesColors.cardDebt },
  { key: "estimated_spending", label: "overview.seg.estimate", color: seriesColors.estimate },
  { key: "planned_expense", label: "overview.seg.planned", color: seriesColors.planned },
] as const;

async function Projection() {
  const { supabase, budget } = await requireBudget();
  const { t, f } = await getI18n();
  const today = todayISO();
  const [rows, flow, liq] = await Promise.all([
    fetchProjection(supabase, budget.id, 6, today), fetchCashFlow(supabase, budget.id, today, 45), fetchLiquidity(supabase, budget.id, today),
  ]);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income + r.planned_income, projectionLoad(r))));
  return (
    <>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label={t("projection.legend")}>
        {parts.filter((p) => p.key !== "card_debt" || rows.some((r) => r.card_debt > 0)).map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: p.color }} />
            {t(p.label)}
          </li>
        ))}
      </ul>
      <ul className="flex flex-col gap-3">
        {rows.map((r, i) => {
          const load = projectionLoad(r);
          return (
            <li key={r.period_start} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">
                  {f.shortDate(r.period_start)} – {f.shortDate(r.period_end)}
                  {i === 0 ? <span className="ms-2 rounded-md bg-primary-soft px-1.5 py-0.5 text-xs text-primary-strong">{t("projection.thisPeriod")}</span> : null}
                </span>
                <span className="flex flex-col items-end">
                  <span className={`font-display text-xl font-semibold tabular-nums ${r.net < 0 ? "text-accent-text" : "text-primary"}`}>
                    {f.money(r.net)}
                  </span>
                  {r.possible_net ? (
                    <span className="text-xs text-muted tabular-nums">{t("projection.withPossible", { amount: f.money(r.net + r.possible_net) })}</span>
                  ) : null}
                </span>
              </div>
              <div className="flex h-3 overflow-hidden rounded-full bg-surface-alt" style={{ width: `${(load / max) * 100}%`, minWidth: load ? "0.75rem" : 0 }}
                role="img" aria-label={t("projection.loadAria", { amount: f.money(load) })}>
                {parts.map((p) => (r[p.key] > 0 ? <div key={p.key} style={{ flex: r[p.key], background: p.color }} /> : null))}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
                <div className="flex justify-between gap-2"><dt className="text-muted">{t("recurring.kind.income")}</dt><dd className="tabular-nums">{f.money(r.income + r.planned_income)}</dd></div>
                {parts.filter((p) => (p.key !== "planned_expense" && p.key !== "card_debt") || r[p.key] > 0).map((p) => (
                  <div key={p.key} className="flex justify-between gap-2"><dt className="text-muted">{t(p.label)}</dt><dd className="tabular-nums">{f.money(r[p.key])}</dd></div>
                ))}
                <div className="flex justify-between gap-2 font-semibold"><dt>{t("projection.totalLoad")}</dt><dd className="tabular-nums">{f.money(load)}</dd></div>
              </dl>
            </li>
          );
        })}
      </ul>
      <CashFlowTable rows={flow} balance={liq.balance} limit={liq.overdraftLimit} days={45} />
      <p className="text-xs text-muted">
        {t("projection.note")}
      </p>
    </>
  );
}
