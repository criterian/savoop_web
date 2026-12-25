import { bankBadge, fetchAccounts, fetchArchived, fetchBanks, fetchCashFlow, fetchLiquidity } from "@savoop/core";
import type { Metadata } from "next";

import { ArchivedAccounts } from "@/components/archived-accounts";
import { CashFlowTable } from "@/components/cash-flow";
import { DefTabs } from "@/components/def-tabs";
import { FormDrawer } from "@/components/form-drawer";
import { DefHead, MovementHint } from "@/components/def-head";
import { PageShell } from "@/components/page-shell";
import { ReorderForm } from "@/components/reorder-form";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { AccountCards } from "./account-cards";
import { AccountForm } from "./account-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.accounts")} · Savoop` };
}
const DAYS = 45;

export default async function AccountsPage({ searchParams }: PageProps<"/[lang]/accounts">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/accounts" title={t("accounts.title")} eyebrow={t("accounts.eyebrow")}>
      <Accounts searchParams={searchParams} />
    </PageShell>
  );
}

async function Accounts({ searchParams }: { searchParams: PageProps<"/[lang]/accounts">["searchParams"] }) {
  const { edit, yeni, g, sirala } = await searchParams;
  const flowTab = g === "akis";
  const { supabase, budget } = await requireBudget();
  const i18n = await getI18n();
  const { t, f } = i18n;
  const today = todayISO();
  const [rows, flow, liq, banks, archived] = await Promise.all([
    fetchAccounts(supabase, budget.id, today), fetchCashFlow(supabase, budget.id, today, DAYS), fetchLiquidity(supabase, budget.id, today), fetchBanks(supabase),
    fetchArchived(supabase, budget.id),
  ]);
  const editing = rows.find((a) => a.id === edit) ?? null;
  return (
    <>
      <DefTabs label={t("common.viewTabs")} tabs={[
        { href: "/accounts", label: t("nav.accounts"), count: rows.length, active: !flowTab },
        { href: "?g=akis", label: t("accounts.tabCashFlow"), active: flowTab },
      ]} />
      {flowTab ? null : (
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <DefHead title={t("nav.accounts")} addLabel={t("accounts.add")} addHref="?yeni=1" action={rows.length > 1 ? { label: t("accounts.reorder"), href: "?sirala=1" } : undefined}
          meta={rows.length ? <span className={liq.balance < 0 ? "text-accent-text" : ""}>{t("common.totalAmount", { amount: f.money(liq.balance) })}</span> : null} />
        {rows.length ? null : <p className="text-sm text-muted">{t("accounts.empty")}</p>}
      </section>
      )}
      {!flowTab && rows.length ? (
        <AccountCards rows={rows} banks={banks} i18n={i18n} />
      ) : null}
      {flowTab ? null : <ArchivedAccounts rows={archived.filter((a) => a.kind !== "credit_card").map((a) => ({ id: a.id, name: a.name, badge: bankBadge(banks, a.kind === "bank" ? a : { name: a.name }) }))} />}
      {!flowTab && sirala && rows.length > 1 ? (
        <FormDrawer closeHref="/accounts" label={t("accounts.reorder")}>
          <ReorderForm budgetId={budget.id} closeHref="/accounts" items={rows.map((a) => ({ id: a.id, name: a.name, badge: bankBadge(banks, a.kind === "bank" ? a : { name: a.name }) }))} />
        </FormDrawer>
      ) : null}
      {flowTab ? (
        <>
          {rows.length ? <MovementHint>{t("accounts.movementHint")}</MovementHint> : null}
          <CashFlowTable rows={flow} balance={liq.balance} limit={liq.overdraftLimit} days={DAYS} />
        </>
      ) : null}
      {editing || yeni ? (
        <FormDrawer closeHref="/accounts" label={editing ? t("common.editTitle", { name: editing.name }) : t("accounts.add")}>
          <AccountForm key={editing?.id ?? "new"} budgetId={budget.id} editing={editing} banks={banks} />
        </FormDrawer>
      ) : null}
    </>
  );
}
