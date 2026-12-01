import { fetchCashFlow, fetchLiquidity, fetchProjection, seriesColors } from "@savoop/core";
import type { Metadata } from "next";

import { CashFlowTable } from "@/components/cash-flow";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

export const metadata: Metadata = { title: "Projeksiyon · Savoop" };

export default function ProjectionPage() {
  return (
    <PageShell active="/projection" title="Ödeme yükü" eyebrow="Önümüzdeki 6 dönem">
      <Projection />
    </PageShell>
  );
}

const parts = [
  { key: "fixed", label: "Sabit", color: seriesColors.fixed },
  { key: "variable", label: "Faturalar", color: seriesColors.bills },
  { key: "installments", label: "Taksitler", color: seriesColors.installments },
  { key: "estimated_spending", label: "Tahmini harcama", color: seriesColors.estimate },
  { key: "planned_expense", label: "Planlı gider", color: seriesColors.planned },
] as const;

async function Projection() {
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, flow, liq] = await Promise.all([
    fetchProjection(supabase, budget.id, 6, today), fetchCashFlow(supabase, budget.id, today, 45), fetchLiquidity(supabase, budget.id, today),
  ]);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income + r.planned_income, r.fixed + r.variable + r.installments + r.estimated_spending + r.planned_expense)));
  return (
    <>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Renkler">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: p.color }} />
            {p.label}
          </li>
        ))}
      </ul>
      <ul className="flex flex-col gap-3">
        {rows.map((r, i) => {
          const load = r.fixed + r.variable + r.installments + r.estimated_spending + r.planned_expense;
          return (
            <li key={r.period_start} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">
                  {shortDate(r.period_start)} – {shortDate(r.period_end)}
                  {i === 0 ? <span className="ml-2 rounded-md bg-primary-soft px-1.5 py-0.5 text-xs text-primary-strong">Bu dönem</span> : null}
                </span>
                <span className="flex flex-col items-end">
                  <span className={`font-display text-xl font-semibold tabular-nums ${r.net < 0 ? "text-accent-text" : "text-primary"}`}>
                    {money(r.net)}
                  </span>
                  {r.possible_net ? (
                    <span className="text-xs text-muted tabular-nums">muhtemellerle {money(r.net + r.possible_net)}</span>
                  ) : null}
                </span>
              </div>
              <div className="flex h-3 overflow-hidden rounded-full bg-surface-alt" style={{ width: `${(load / max) * 100}%`, minWidth: load ? "0.75rem" : 0 }}
                role="img" aria-label={`Ödeme yükü ${money(load)}`}>
                {parts.map((p) => (r[p.key] > 0 ? <div key={p.key} style={{ flex: r[p.key], background: p.color }} /> : null))}
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
                <div className="flex justify-between gap-2"><dt className="text-muted">Gelir</dt><dd className="tabular-nums">{money(r.income + r.planned_income)}</dd></div>
                {parts.filter((p) => p.key !== "planned_expense" || r.planned_expense > 0).map((p) => (
                  <div key={p.key} className="flex justify-between gap-2"><dt className="text-muted">{p.label}</dt><dd className="tabular-nums">{money(r[p.key])}</dd></div>
                ))}
                <div className="flex justify-between gap-2 font-semibold"><dt>Toplam yük</dt><dd className="tabular-nums">{money(load)}</dd></div>
              </dl>
            </li>
          );
        })}
      </ul>
      <CashFlowTable rows={flow} balance={liq.balance} limit={liq.overdraftLimit} days={45} />
      <p className="text-xs text-muted">
        Nakit bakışı: karttan ödenen faturalar ve taksitler, kartın son ödeme gününün düştüğü döneme yazılır.
        Gelire tek seferlik beklenen gelirler de dahildir; &ldquo;belki&rdquo; işaretli kalemler yalnızca &ldquo;muhtemellerle&rdquo; satırına girer.
      </p>
    </>
  );
}
