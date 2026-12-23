import { budgetPeriod, cardFloats, upcomingTitle, fetchBanks, fetchCardDebts, fetchCards, fetchCashFlow, fetchHolidays, fetchLiquidity, fetchMarketRates, fetchMyRates, fetchRateAlerts, fetchNetWorth, fetchProjection, fetchProjectionItems, fetchUpcoming, projectionLoad, seriesColors, type UpcomingRow } from "@savoop/core";
import { Suspense } from "react";

import { BestCard } from "@/components/best-card";
import { CashSummary } from "@/components/cash-flow";
import { LoadBreakdown } from "@/components/load-breakdown";
import { NetWorthChart } from "@/components/net-worth-chart";
import { AnnouncementBar } from "@/components/announcement-bar";
import { AppBar } from "@/components/app-bar";
import { QuickAddFab } from "@/components/quick-add-fab";
import { RatesCard } from "@/components/rates-card";
import { getAccount } from "@/lib/account";
import { Sidebar } from "@/components/sidebar";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";
import type { I18n } from "@savoop/core";

export default async function OverviewPage() {
  const { t } = await getI18n();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active="/" />
      <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 pb-28 pt-2 md:px-8 md:pb-28 md:pt-3">
        <Suspense fallback={<p className="text-sm text-muted">{t("common.loading")}</p>}>
          <Overview />
        </Suspense>
      </main>
      <QuickAddFab />
    </div>
  );
}

async function Overview() {
  const { supabase, budget } = await requireBudget();
  const i18n = await getI18n();
  const { t, f } = i18n;
  // Not: sunucu saat dilimi; kullanıcı saat dilimi profiles.timezone'dan okunacak.
  const today = todayISO();
  const { start, end } = budgetPeriod(budget.period_start_day, today);
  const [projection, upcoming, flow, liq, nw, myRates, allRates, alerts, me, items, floats, banks] = await Promise.all([
    fetchProjection(supabase, budget.id, 6, today),
    fetchUpcoming(supabase, budget.id, today, 30),
    fetchCashFlow(supabase, budget.id, today, 45),
    fetchLiquidity(supabase, budget.id, today),
    fetchNetWorth(supabase, budget.id, today),
    fetchMyRates(supabase),
    fetchMarketRates(supabase),
    fetchRateAlerts(supabase).catch(() => []),
    getAccount(),
    // eski sunucuda fonksiyon yoksa döküm kredi / abonelik ayrımı olmadan gösterilir
    fetchProjectionItems(supabase, budget.id, 2, today).catch(() => null),
    // öneri kartı yüklenemezse özet yine açılır
    Promise.all([fetchCards(supabase, budget.id), fetchCardDebts(supabase, budget.id, today), fetchHolidays(supabase, budget.country, today)])
      .then(([cards, debts, holidays]) => (cards.length > 1 ? cardFloats(cards, debts, holidays, today) : [])).catch(() => []),
    fetchBanks(supabase),
  ]);
  const p = projection[0];
  const load = projectionLoad(p);
  const nextLoad = projection[1] ? projectionLoad(projection[1]) : 0;
  const income = p.income + p.planned_income;
  const segments = [
    { label: t("overview.seg.fixed"), value: p.fixed, color: seriesColors.fixed },
    { label: t("overview.seg.bills"), value: p.variable, color: seriesColors.bills },
    { label: t("nav.installments"), value: p.installments, color: seriesColors.installments },
    ...(p.card_debt ? [{ label: t("overview.seg.cardDebt"), value: p.card_debt, color: seriesColors.cardDebt }] : []),
    { label: t("overview.seg.estimate"), value: p.estimated_spending, color: seriesColors.estimate },
    ...(p.planned_expense ? [{ label: t("overview.seg.planned"), value: p.planned_expense, color: seriesColors.planned }] : []),
  ];
  const max = Math.max(1, ...projection.map((r) => Math.max(r.income + r.planned_income, r.income + r.planned_income - r.net)));

  return (
    <>
      <AppBar eyebrow={t("overview.eyebrow", { budget: budget.name, day: budget.period_start_day })} title={`${f.shortDate(start)} – ${f.shortDate(end)}`} />
      <AnnouncementBar />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label={t("overview.periodSummary")}>
        <Kpi label={t("overview.income")} value={f.money(income)} sub={t("overview.incomeSub")} />
        <Kpi label={t("overview.load")} value={f.money(load)} sub={t("overview.loadSub")}
          note={nextLoad > 0 ? t("overview.loadNext", { amount: f.money(nextLoad) }) : undefined} />
        <div className="flex flex-col gap-3 rounded-2xl bg-hero p-5 text-white">
          <span className="text-sm text-hero-muted">{t("overview.net")}</span>
          <span className="font-display text-3xl font-semibold tabular-nums">{f.money(p.net)}</span>
          {load > 0 ? (
            <>
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={t("overview.loadBreakdown")}>
                {segments.filter((s) => s.value > 0).map((s) => (
                  <div key={s.label} style={{ flex: s.value, background: s.color }} />
                ))}
              </div>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-hero-muted">
                {segments.map((s) => (
                  <li key={s.label} className="flex items-center gap-1.5">
                    <span className="size-2 rounded-sm" style={{ background: s.color }} />
                    {s.label} {f.money(s.value)}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <span className="text-xs text-hero-muted">{t("overview.netEmpty")}</span>
          )}
        </div>
      </section>

      <BestCard floats={floats} banks={banks} i18n={i18n} />

      {load > 0 || nextLoad > 0 ? <LoadBreakdown rows={projection.slice(0, 2)} items={items} i18n={i18n} /> : null}

      <CashSummary rows={flow} balance={liq.balance} limit={liq.overdraftLimit} days={45} />

      <NetWorthChart nw={nw} />

      <RatesCard rates={myRates} all={allRates} alerts={alerts} isPro={me.isPro} />

      {load === 0 && income === 0 ? (
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">{t("overview.startTitle")}</h2>
          <p className="text-sm text-muted">{t("overview.startBody")}</p>
          <div className="flex flex-wrap gap-2">
            {[
              { label: t("overview.start.income"), href: "/income?yeni=gelir#duzenle" },
              { label: t("overview.start.card"), href: "/cards?yeni=1#duzenle" },
              { label: t("overview.start.fixed"), href: "/recurring?yeni=sabit#duzenle" },
              { label: t("overview.start.bill"), href: "/recurring?yeni=fatura#duzenle" },
            ].map((d) => (
              <a key={d.href} href={d.href} className="flex min-h-10 items-center rounded-full bg-primary-soft px-4 text-sm font-semibold text-primary-strong">+ {d.label}</a>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">{t("overview.upcoming", { count: 30 })}</h2>
          {upcoming.length ? (
            <ul className="flex flex-col divide-y divide-line">
              {upcoming.map((u) => (
                <UpcomingItem key={`${u.kind}-${u.title}-${u.due_date}`} u={u} i18n={i18n} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">{t("overview.upcomingEmpty")}</p>
          )}
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">{t("overview.nextPeriods")}</h2>
          <ul className="flex flex-col gap-4">
            {projection.map((r) => {
              const l = projectionLoad(r) - r.planned_expense;
              return (
                <li key={r.period_start} className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-sm">
                    <span>{f.shortDate(r.period_start)} – {f.shortDate(r.period_end)}</span>
                    <span className={`font-semibold tabular-nums ${r.net < 0 ? "text-accent-text" : "text-primary"}`}>{f.money(r.net)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-alt">
                    <div className="h-2 rounded-full bg-primary-strong" style={{ width: `${Math.min(l / max, 1) * 100}%` }} />
                  </div>
                  <span className="text-xs text-muted tabular-nums">{t("overview.periodLine", { load: f.money(l), income: f.money(r.income) })}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </>
  );
}

function UpcomingItem({ u, i18n }: { u: UpcomingRow; i18n: I18n }) {
  const { t, f } = i18n;
  const shifted = u.original_due_date && u.original_due_date !== u.due_date;
  const title = upcomingTitle(u, t);
  const note =
    u.kind === "card_statement"
      ? t("overview.statementEstimate", { amount: f.money(u.amount ?? 0) })
      : u.account_name && u.kind !== "card_due"
        ? `${u.account_name}${u.is_estimate ? ` · ${t("common.estimatedLower")}` : ""}`
        : u.is_estimate ? t("common.estimated") : "";
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-alt text-sm font-semibold">{f.number(Number(u.due_date.slice(8)))}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-semibold">{title}</span>
        {shifted ? (
          <span className="self-start rounded-md bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent-text">
            {f.shiftNote(u.original_due_date!, u.due_date)}
          </span>
        ) : note ? (
          <span className="text-xs text-muted">{note}</span>
        ) : null}
      </span>
      <span className="text-sm font-semibold tabular-nums">
        {u.kind === "card_statement" || u.amount == null ? "—" : `${u.is_estimate ? "~" : ""}${f.money(u.amount)}`}
      </span>
    </li>
  );
}

function Kpi({ label, value, sub, note }: { label: string; value: string; sub: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
      <span className="text-sm text-muted">{label}</span>
      <span className="font-display text-3xl font-semibold tabular-nums">{value}</span>
      {note ? <span className="text-sm font-semibold tabular-nums">{note}</span> : null}
      <span className="text-xs text-muted">{sub}</span>
    </div>
  );
}
