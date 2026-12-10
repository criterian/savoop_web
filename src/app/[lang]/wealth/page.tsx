import {
  fetchAccounts, fetchDeposits, fetchGoals, fetchHoldings, fetchMarketRates, fetchNetWorth, goalProgress, holdingGain, holdingKindKey, holdingValue,
  netWorthKey, rateShortName,
} from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DefHead } from "@/components/def-head";
import { FormDrawer } from "@/components/form-drawer";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { DepositForm } from "./deposit-form";
import { DepositMature } from "./deposit-mature";
import { GoalForm } from "./goal-form";
import { HoldingForm } from "./holding-form";
import { HoldingPrice } from "./holding-price";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.wealth")} · Savoop` };
}

export default async function WealthPage({ searchParams }: PageProps<"/[lang]/wealth">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/wealth" title={t("nav.wealth")} eyebrow={t("wealth.eyebrow")}>
      <Wealth searchParams={searchParams} />
    </PageShell>
  );
}

const card = "flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5";
const editLink = "min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline";

async function Wealth({ searchParams }: { searchParams: PageProps<"/[lang]/wealth">["searchParams"] }) {
  const { edit, yeni } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const i18n = await getI18n();
  const { t, f } = i18n;
  const pct = (r: number) => f.percent(r, 2);
  const money = f.money;
  const shortDate = f.shortDate;
  const today = todayISO();
  const [nw, deposits, holdings, goals, accounts, rates] = await Promise.all([
    fetchNetWorth(supabase, budget.id, today), fetchDeposits(supabase, budget.id, today), fetchHoldings(supabase, budget.id),
    fetchGoals(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today), fetchMarketRates(supabase),
  ]);
  const ticker = rates.filter((r) => ["USD", "EUR", "GBP", "GRAM", "CEYREK"].includes(r.code));
  const [editKind, editId] = typeof edit === "string" ? edit.split(":") : [];
  const editingDeposit = editKind === "deposit" ? deposits.find((d) => d.id === editId) ?? null : null;
  const editingHolding = editKind === "holding" ? holdings.find((h) => h.id === editId) ?? null : null;
  const editingGoal = editKind === "goal" ? goals.find((g) => g.id === editId) ?? null : null;
  const goalAccounts = [
    ...accounts.map((a) => ({ id: a.id, name: a.name })),
    ...deposits.map((d) => ({ id: d.id, name: d.name })),
  ];
  const holdingsTotal = holdings.reduce((s, h) => s + holdingValue(h), 0);

  return (
    <>
      <section className={`${card} gap-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">{t("netWorth.net")}</h2>
          <span className={`font-display text-2xl font-semibold tabular-nums ${nw.total < 0 ? "text-accent-text" : "text-primary"}`}>{money(nw.total)}</span>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {nw.parts.filter((p) => p.amount !== 0).map((p) => (
            <div key={p.part} className="flex justify-between gap-2">
              <dt className="text-muted">{t(netWorthKey[p.part])}</dt>
              <dd className={`tabular-nums ${p.amount < 0 ? "text-accent-text" : ""}`}>{money(p.amount)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">
          {t("wealth.netWorthNote", { assets: money(nw.assets), debts: money(Math.abs(nw.liabilities)) })}
        </p>
      </section>

      <section className={card}>
        <DefHead title={t("wealth.deposits.title")} addLabel={t("wealth.deposits.add")} addHref="?yeni=vadeli" />
        {deposits.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {deposits.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{d.name}</span>
                  <span className="text-xs text-muted">
                    {t("wealth.deposits.annual", { rate: pct(d.deposit_rate) })}{d.withholding_rate ? ` · ${t("wealth.deposits.withholding", { rate: pct(d.withholding_rate) })}` : ""} · {t("wealth.deposits.maturity", { date: shortDate(d.deposit_end) })}
                    {d.days_left ? ` (${t("wealth.deposits.daysLeft", { count: d.days_left })})` : ` · ${t("wealth.deposits.matured")}`} · {t("wealth.deposits.expectedInterest", { amount: money(d.expected_interest, d.currency) })}
                  </span>
                </span>
                <span className="text-end">
                  <span className="block text-sm font-semibold tabular-nums">{money(d.balance, d.currency)}</span>
                  {d.currency !== "TRY" && d.balance_base != null ? <span className="block text-xs text-muted tabular-nums">≈ {money(d.balance_base)}</span> : null}
                </span>
                <DepositMature deposit={d} accounts={accounts} today={today} />
                <Link href={`?edit=deposit:${d.id}`} className={editLink}>{t("common.edit")}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("wealth.deposits.empty")}</p>
        )}
      </section>
      {editingDeposit || yeni === "vadeli" ? (
        <FormDrawer closeHref="/wealth" label={editingDeposit ? t("common.editTitle", { name: editingDeposit.name }) : t("wealth.deposits.add")}>
          <DepositForm key={editingDeposit?.id ?? "new-deposit"} budgetId={budget.id} today={today} accounts={accounts} editing={editingDeposit} />
        </FormDrawer>
      ) : null}

      <section className={card}>
        <DefHead title={t("wealth.holdings.title")} addLabel={t("wealth.holdings.add")} addHref="?yeni=varlik"
          meta={holdings.length ? t("common.totalAmount", { amount: money(holdingsTotal) }) : null} />
        {ticker.length ? (
          <p className="text-xs text-muted tabular-nums">
            {ticker.map((r) => `${rateShortName(r, i18n)} ${f.rate(r.price)}`).join(" · ")}
          </p>
        ) : null}
        {holdings.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {holdings.map((h) => {
              const gain = holdingGain(h);
              return (
                <li key={h.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{h.name}</span>
                    <span className="text-xs text-muted">
                      {t(holdingKindKey[h.kind])} · {f.decimal(h.quantity)} {h.unit} × {f.rate(h.unit_price)} · {t(h.price_code ? "wealth.holdings.auto" : "wealth.holdings.manual")}, {shortDate(h.price_on)}
                      {gain != null ? <span className={gain < 0 ? "text-accent-text" : "text-primary"}> · {gain >= 0 ? "+" : ""}{money(gain)}</span> : null}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{money(holdingValue(h))}</span>
                  {h.price_code ? null : <HoldingPrice holding={h} />}
                  <Link href={`?edit=holding:${h.id}`} className={editLink}>{t("common.edit")}</Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("wealth.holdings.empty")}</p>
        )}
      </section>
      {editingHolding || yeni === "varlik" ? (
        <FormDrawer closeHref="/wealth" label={editingHolding ? t("common.editTitle", { name: editingHolding.name }) : t("wealth.holdings.add")}>
          <HoldingForm key={editingHolding?.id ?? "new-holding"} budgetId={budget.id} editing={editingHolding} rates={rates} />
        </FormDrawer>
      ) : null}

      <section className={card}>
        <DefHead title={t("wealth.goals.title")} addLabel={t("wealth.goals.add")} addHref="?yeni=hedef" />
        {goals.length ? (
          <ul className="flex flex-col gap-4 py-2">
            {goals.map((g) => {
              const done = g.current_amount >= g.target_amount;
              return (
                <li key={g.id} className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold">{g.name}</span>
                    <span className="tabular-nums">{money(g.current_amount)} <span className="text-muted">/ {money(g.target_amount)}</span></span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-alt">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${goalProgress(g) * 100}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span>
                      {done ? t("wealth.goals.reached") : g.monthly_needed != null
                        ? t("wealth.goals.monthlyNeeded", { date: shortDate(g.target_date!), amount: money(g.monthly_needed) })
                        : g.target_date ? `${shortDate(g.target_date)}` : t("wealth.goals.noDate")}
                      {g.account_name ? ` · ${t("wealth.goals.fromAccount", { account: g.account_name })}` : ""}
                    </span>
                    <Link href={`?edit=goal:${g.id}`} className={editLink}>{t("common.edit")}</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("wealth.goals.empty")}</p>
        )}
      </section>
      {editingGoal || yeni === "hedef" ? (
        <FormDrawer closeHref="/wealth" label={editingGoal ? t("common.editTitle", { name: editingGoal.name }) : t("wealth.goals.add")}>
          <GoalForm key={editingGoal?.id ?? "new-goal"} budgetId={budget.id} accounts={goalAccounts} editing={editingGoal} />
        </FormDrawer>
      ) : null}
    </>
  );
}
