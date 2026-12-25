import {
  depositFace, fetchAccounts, fetchBanks, fetchDeposits, fetchGoals, fetchHoldings, fetchMarketRates, fetchNetWorth, goalFace, holdingFace, holdingValue,
  netWorthKey, rateShortName,
} from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { FaceCard, faceButton, FaceGrid } from "@/components/card-face";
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

async function Wealth({ searchParams }: { searchParams: PageProps<"/[lang]/wealth">["searchParams"] }) {
  const { edit, yeni } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const i18n = await getI18n();
  const { t, f } = i18n;
  const money = f.money;
  const today = todayISO();
  const [nw, deposits, holdings, goals, accounts, rates, banks] = await Promise.all([
    fetchNetWorth(supabase, budget.id, today), fetchDeposits(supabase, budget.id, today), fetchHoldings(supabase, budget.id),
    fetchGoals(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today), fetchMarketRates(supabase), fetchBanks(supabase),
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
        {deposits.length ? null : <p className="text-sm text-muted">{t("wealth.deposits.empty")}</p>}
      </section>
      {deposits.length ? (
        <FaceGrid>
          {deposits.map((d, i) => (
            <FaceCard key={d.id} index={i} face={depositFace(d, banks, i18n)}>
              <DepositMature deposit={d} accounts={accounts} today={today} />
              <Link href={`?edit=deposit:${d.id}`} scroll={false} aria-label={t("common.editTitle", { name: d.name })} className={faceButton}>{t("common.edit")}</Link>
            </FaceCard>
          ))}
        </FaceGrid>
      ) : null}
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
        {holdings.length ? null : <p className="text-sm text-muted">{t("wealth.holdings.empty")}</p>}
      </section>
      {holdings.length ? (
        <FaceGrid>
          {holdings.map((h, i) => (
            <FaceCard key={h.id} index={i} face={holdingFace(h, i18n)}>
              {h.price_code ? null : <HoldingPrice holding={h} />}
              <Link href={`?edit=holding:${h.id}`} scroll={false} aria-label={t("common.editTitle", { name: h.name })} className={faceButton}>{t("common.edit")}</Link>
            </FaceCard>
          ))}
        </FaceGrid>
      ) : null}
      {editingHolding || yeni === "varlik" ? (
        <FormDrawer closeHref="/wealth" label={editingHolding ? t("common.editTitle", { name: editingHolding.name }) : t("wealth.holdings.add")}>
          <HoldingForm key={editingHolding?.id ?? "new-holding"} budgetId={budget.id} editing={editingHolding} rates={rates} />
        </FormDrawer>
      ) : null}

      <section className={card}>
        <DefHead title={t("wealth.goals.title")} addLabel={t("wealth.goals.add")} addHref="?yeni=hedef" />
        {goals.length ? null : <p className="text-sm text-muted">{t("wealth.goals.empty")}</p>}
      </section>
      {goals.length ? (
        <FaceGrid>
          {goals.map((g, i) => (
            <FaceCard key={g.id} index={i} face={goalFace(g, i18n)}>
              <Link href={`?edit=goal:${g.id}`} scroll={false} aria-label={t("common.editTitle", { name: g.name })} className={faceButton}>{t("common.edit")}</Link>
            </FaceCard>
          ))}
        </FaceGrid>
      ) : null}
      {editingGoal || yeni === "hedef" ? (
        <FormDrawer closeHref="/wealth" label={editingGoal ? t("common.editTitle", { name: editingGoal.name }) : t("wealth.goals.add")}>
          <GoalForm key={editingGoal?.id ?? "new-goal"} budgetId={budget.id} accounts={goalAccounts} editing={editingGoal} />
        </FormDrawer>
      ) : null}
    </>
  );
}
