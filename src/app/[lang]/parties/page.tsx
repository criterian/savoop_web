import {
  fetchAccounts, fetchArchived, fetchExpenseCategories, fetchIncomeCategories, fetchParties, fetchPartyRows, partyFace, partyTotals,
} from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { AccountMore } from "@/components/account-more";
import { ArchivedAccounts } from "@/components/archived-accounts";
import { faceButton, FaceCard, FaceGrid } from "@/components/card-face";
import { DefHead } from "@/components/def-head";
import { FormDrawer } from "@/components/form-drawer";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { PartyEntryForm } from "./entry-form";
import { PartyLedger } from "./ledger";
import { PartyForm } from "./party-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.parties")} · Savoop` };
}

export default async function PartiesPage({ searchParams }: PageProps<"/[lang]/parties">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/parties" title={t("nav.parties")} eyebrow={t("parties.eyebrow")}>
      <Parties searchParams={searchParams} />
    </PageShell>
  );
}

/** ?cari=: o carinin ekstresi; ?hareket=1 hareket formu, ?yeni / ?edit tanım formu */
async function Parties({ searchParams }: { searchParams: PageProps<"/[lang]/parties">["searchParams"] }) {
  const { cari, hareket, yeni, edit } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const i18n = await getI18n();
  const { t, f } = i18n;
  const today = todayISO();
  const rows = await fetchParties(supabase, budget.id, today);
  const open = rows.find((p) => p.id === cari) ?? null;
  const editing = rows.find((p) => p.id === edit) ?? null;

  if (open) {
    const closeHref = `/parties?cari=${open.id}`;
    const [lines, form] = await Promise.all([
      fetchPartyRows(supabase, budget.id, open.id, budget.period_start_day, today),
      hareket ? Promise.all([fetchAccounts(supabase, budget.id, today), fetchExpenseCategories(supabase, budget.id), fetchIncomeCategories(supabase, budget.id)]) : null,
    ]);
    return (
      <>
        <Link href="/parties" className="self-start text-sm font-semibold text-primary underline-offset-2 hover:underline"><span aria-hidden className="inline-block rtl:rotate-180">‹</span> {t("parties.back")}</Link>
        <PartyLedger party={open} rows={lines} today={today} i18n={i18n} />
        {form ? (
          <FormDrawer closeHref={closeHref} label={`${open.name}: ${t("parties.entry")}`}>
            <PartyEntryForm budgetId={budget.id} party={open} today={today} accounts={form[0]} categories={form[1]} incomeCategories={form[2]} closeHref={closeHref} />
          </FormDrawer>
        ) : null}
      </>
    );
  }

  const archived = await fetchArchived(supabase, budget.id, ["party"]);
  const totals = partyTotals(rows);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <DefHead title={t("nav.parties")} addLabel={t("parties.add")} addHref="?yeni=1"
          meta={rows.length ? (
            <>
              <span className="font-semibold text-primary">{t("debts.receivableTotal", { amount: f.money(totals.receivable) })}</span>
              {" · "}
              <span className="font-semibold text-accent-text">{t("debts.payableTotal", { amount: f.money(totals.payable) })}</span>
            </>
          ) : null} />
        {rows.length ? null : <p className="text-sm text-muted">{t("parties.empty")}</p>}
      </section>
      {rows.length ? (
        <FaceGrid>
          {rows.map((p, i) => (
            <FaceCard key={p.id} index={i} face={partyFace(p, i18n)}>
              <Link href={`?cari=${p.id}`} aria-label={`${p.name}: ${t("nav.group.moves")}`} className={faceButton}>{t("nav.group.moves")}</Link>
              <Link href={`?cari=${p.id}&hareket=1`} aria-label={`${p.name}: ${t("parties.entry")}`} className={faceButton}>{t("parties.entry")}</Link>
              <Link href={`?edit=${p.id}`} scroll={false} aria-label={`${p.name}: ${t("common.edit")}`} className={faceButton}>{t("common.edit")}</Link>
              <AccountMore kind="party" id={p.id} name={p.name} excluded={p.exclude_from_stats} />
            </FaceCard>
          ))}
        </FaceGrid>
      ) : null}
      <ArchivedAccounts rows={archived.map((a) => ({ id: a.id, name: a.name }))} />
      {editing || yeni ? (
        <FormDrawer closeHref="/parties" label={editing ? t("common.editTitle", { name: editing.name }) : t("parties.addTitle")}>
          <PartyForm key={editing?.id ?? "new"} budgetId={budget.id} editing={editing} />
        </FormDrawer>
      ) : null}
    </>
  );
}
