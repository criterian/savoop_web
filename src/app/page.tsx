import { budgetPeriod, fetchCashFlow, fetchLiquidity, fetchMarketRates, fetchMyRates, fetchNetWorth, fetchProjection, fetchUpcoming, seriesColors, type UpcomingRow } from "@savoop/core";
import { Suspense } from "react";

import { CashSummary } from "@/components/cash-flow";
import { RatesCard } from "@/components/rates-card";
import { Sidebar } from "@/components/sidebar";
import { requireBudget } from "@/lib/data";
import { money, shiftNote, shortDate, todayISO } from "@/lib/format";

export default function OverviewPage() {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active="/" />
      <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 py-6 md:px-8 md:py-7">
        <Suspense fallback={<p className="text-sm text-muted">Yükleniyor…</p>}>
          <Overview />
        </Suspense>
      </main>
    </div>
  );
}

async function Overview() {
  const { supabase, budget } = await requireBudget();
  // Not: sunucu saat dilimi; kullanıcı saat dilimi profiles.timezone'dan okunacak.
  const today = todayISO();
  const { start, end } = budgetPeriod(budget.period_start_day, today);
  const [projection, upcoming, flow, liq, nw, myRates, allRates] = await Promise.all([
    fetchProjection(supabase, budget.id, 6, today),
    fetchUpcoming(supabase, budget.id, today, 30),
    fetchCashFlow(supabase, budget.id, today, 45),
    fetchLiquidity(supabase, budget.id, today),
    fetchNetWorth(supabase, budget.id, today),
    fetchMyRates(supabase),
    fetchMarketRates(supabase),
  ]);
  const p = projection[0];
  const load = p.fixed + p.variable + p.installments + p.estimated_spending + p.planned_expense;
  const income = p.income + p.planned_income;
  const segments = [
    { label: "Sabit", value: p.fixed, color: seriesColors.fixed },
    { label: "Faturalar", value: p.variable, color: seriesColors.bills },
    { label: "Taksitler", value: p.installments, color: seriesColors.installments },
    { label: "Tahmini harcama", value: p.estimated_spending, color: seriesColors.estimate },
    ...(p.planned_expense ? [{ label: "Planlı gider", value: p.planned_expense, color: seriesColors.planned }] : []),
  ];
  const max = Math.max(1, ...projection.map((r) => Math.max(r.income + r.planned_income, r.income + r.planned_income - r.net)));

  return (
    <>
      <header className="flex flex-col gap-0.5">
        <span className="text-sm text-muted">{budget.name} · devir günü {budget.period_start_day}</span>
        <h1 className="font-display text-2xl font-semibold">
          {shortDate(start)} – {shortDate(end)}
        </h1>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Dönem özeti">
        <Kpi label="Dönem geliri" value={money(income)} sub="Maaş, beklenen ve tahmini gelirler" />
        <Kpi label="Toplam ödeme yükü" value={money(load)} sub="Sabit, fatura, taksit ve tahmini harcama" />
        <div className="flex flex-col gap-3 rounded-2xl bg-hero p-5 text-white">
          <span className="text-sm text-hero-muted">Tahmini net kalan</span>
          <span className="font-display text-3xl font-semibold tabular-nums">{money(p.net)}</span>
          {load > 0 ? (
            <>
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Ödeme yükü dağılımı">
                {segments.filter((s) => s.value > 0).map((s) => (
                  <div key={s.label} style={{ flex: s.value, background: s.color }} />
                ))}
              </div>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-hero-muted">
                {segments.map((s) => (
                  <li key={s.label} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-sm" style={{ background: s.color }} />
                    {s.label} {money(s.value)}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <span className="text-xs text-hero-muted">Gelirini, kartlarını ve düzenli ödemelerini ekledikçe tahmin burada oluşacak.</span>
          )}
        </div>
      </section>

      <CashSummary rows={flow} balance={liq.balance} limit={liq.overdraftLimit} days={45} />

      <RatesCard rates={myRates} all={allRates} />

      {nw.parts.some((x) => x.amount !== 0 && x.part !== "liquid") ? (
        <a href="/wealth" className="flex items-baseline justify-between gap-3 rounded-2xl border border-line bg-surface p-5 hover:border-primary">
          <span className="flex flex-col">
            <span className="text-sm font-semibold">Net varlık</span>
            <span className="text-xs text-muted">Varlıklar {money(nw.assets)} · borçlar {money(Math.abs(nw.liabilities))}</span>
          </span>
          <span className={`font-display text-xl font-semibold tabular-nums ${nw.total < 0 ? "text-accent-text" : ""}`}>{money(nw.total)}</span>
        </a>
      ) : null}

      {load === 0 && income === 0 ? (
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Başlamak için ekle</h2>
          <p className="text-sm text-muted">Maaşını, kartlarını ve kira, fatura gibi düzenli ödemelerini girince dönem sonu tahmini hesaplanır.</p>
          <div className="flex flex-wrap gap-2">
            <a href="/recurring" className="flex min-h-10 items-center rounded-full bg-primary-soft px-4 text-sm font-semibold text-primary-strong">+ Gelir ve ödemeler</a>
            <a href="/cards" className="flex min-h-10 items-center rounded-full bg-primary-soft px-4 text-sm font-semibold text-primary-strong">+ Kart</a>
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Yaklaşan ödemeler · 30 gün</h2>
          {upcoming.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {upcoming.map((u) => (
                <UpcomingItem key={`${u.kind}-${u.title}-${u.due_date}`} u={u} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Kart, kira veya fatura eklediğinde yaklaşan ödemeler burada görünecek.</p>
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">Önümüzdeki dönemler</h2>
          <ul className="flex flex-col gap-4">
            {projection.map((r) => {
              const l = r.fixed + r.variable + r.installments + r.estimated_spending;
              return (
                <li key={r.period_start} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-sm">
                    <span>{shortDate(r.period_start)} – {shortDate(r.period_end)}</span>
                    <span className={`font-semibold tabular-nums ${r.net < 0 ? "text-accent-text" : "text-primary"}`}>{money(r.net)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-alt">
                    <div className="h-2 rounded-full bg-primary-strong" style={{ width: `${Math.min(l / max, 1) * 100}%` }} />
                  </div>
                  <span className="text-xs text-muted tabular-nums">Yük {money(l)} · Gelir {money(r.income)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </>
  );
}

function UpcomingItem({ u }: { u: UpcomingRow }) {
  const shifted = u.original_due_date && u.original_due_date !== u.due_date;
  const title = u.kind === "card_due" ? `${u.title} · son ödeme` : u.kind === "card_statement" ? `${u.title} · hesap kesim` : u.kind === "deposit_due" ? `${u.title} · vade sonu` : u.title;
  const note =
    u.kind === "card_statement"
      ? `Ekstre tahmini ${money(u.amount ?? 0)}`
      : u.account_name && u.kind !== "card_due"
        ? `${u.account_name}${u.is_estimate ? " · tahmini" : ""}`
        : u.is_estimate ? "Tahmini" : "";
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-alt text-sm font-semibold">{Number(u.due_date.slice(8))}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold">{title}</span>
        {shifted ? (
          <span className="self-start rounded-md bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent-text">
            {shiftNote(u.original_due_date!, u.due_date)}
          </span>
        ) : note ? (
          <span className="text-xs text-muted">{note}</span>
        ) : null}
      </span>
      <span className="text-sm font-semibold tabular-nums">
        {u.kind === "card_statement" || u.amount == null ? "—" : `${u.is_estimate ? "~" : ""}${money(u.amount)}`}
      </span>
    </li>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
      <span className="text-sm text-muted">{label}</span>
      <span className="font-display text-3xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-muted">{sub}</span>
    </div>
  );
}
