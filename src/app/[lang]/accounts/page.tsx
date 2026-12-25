import { accountKindKey, bankBadge, fetchAccounts, fetchBanks, fetchCashFlow, fetchLiquidity } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { BankBadge } from "@/components/bank-badge";
import { CashFlowTable } from "@/components/cash-flow";
import { DefTabs } from "@/components/def-tabs";
import { FormDrawer } from "@/components/form-drawer";
import { DefHead, MovementHint } from "@/components/def-head";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { AccountForm } from "./account-form";
import { IbanActions } from "./iban-actions";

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
  const { edit, yeni, g } = await searchParams;
  const flowTab = g === "akis";
  const { supabase, budget } = await requireBudget();
  const { t, f } = await getI18n();
  const today = todayISO();
  const [rows, flow, liq, banks] = await Promise.all([
    fetchAccounts(supabase, budget.id, today), fetchCashFlow(supabase, budget.id, today, DAYS), fetchLiquidity(supabase, budget.id, today), fetchBanks(supabase),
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
        <DefHead title={t("nav.accounts")} addLabel={t("accounts.add")} addHref="?yeni=1"
          meta={rows.length ? <span className={liq.balance < 0 ? "text-accent-text" : ""}>{t("common.totalAmount", { amount: f.money(liq.balance) })}</span> : null} />
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <BankBadge badge={bankBadge(banks, a.kind === "bank" ? a : { name: a.name })} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{a.name}</span>
                  <span className="text-xs text-muted">
                    {t(accountKindKey[a.kind])}
                    {a.currency !== "TRY" ? ` · ${a.currency}` : ""}
                    {a.overdraft_limit > 0 ? ` · ${t("accounts.overdraftShort", { amount: f.money(a.overdraft_limit, a.currency) })}` : ""}
                    {a.overdraft_due_day ? ` · ${t("accounts.overdraftDueShort", { day: f.number(a.overdraft_due_day) })}` : ""}
                    {a.is_default ? ` · ${t("accounts.default")}` : ""}
                    {a.balance_checked_on ? ` · ${t("accounts.updatedOn", { date: f.shortDate(a.balance_checked_on) })}` : ""}
                  </span>
                  <IbanActions account={a} />
                  <Link href={`/transactions?donem=all&hesap=${a.id}`} aria-label={`${a.name}: ${t("nav.group.moves")}`}
                    className="mt-2 min-h-9 self-start rounded-lg bg-primary-soft px-3 text-xs font-semibold leading-9 text-primary-strong hover:brightness-95">{t("nav.group.moves")}</Link>
                </span>
                <span className="text-end">
                  <span className={`block text-sm font-semibold tabular-nums ${a.balance < 0 ? "text-accent-text" : ""}`}>{f.money(a.balance, a.currency)}</span>
                  {a.currency !== "TRY" && a.balance_base != null ? <span className="block text-xs text-muted tabular-nums">≈ {f.money(a.balance_base)}</span> : null}
                  {a.balance < 0 ? <span className="block text-xs text-accent-text">{t("accounts.overdraftInUse")}</span> : null}
                </span>
                <Link href={`?edit=${a.id}`} className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">
                  {t("common.edit")}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("accounts.empty")}</p>
        )}
      </section>
      )}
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
