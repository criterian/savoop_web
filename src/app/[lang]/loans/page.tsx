import { fetchAccounts, fetchBanks, fetchLoans, loanFace, loanSummary } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { FaceCard, faceButton, FaceGrid } from "@/components/card-face";
import { DefHead } from "@/components/def-head";
import { FormDrawer } from "@/components/form-drawer";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { LoanForm } from "./loan-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.loans")} · Savoop` };
}

export default async function LoansPage({ searchParams }: PageProps<"/[lang]/loans">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/loans" title={t("nav.loans")} eyebrow={t("loans.eyebrow")}>
      <Loans searchParams={searchParams} />
    </PageShell>
  );
}

async function Loans({ searchParams }: { searchParams: PageProps<"/[lang]/loans">["searchParams"] }) {
  const { edit, yeni } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const i18n = await getI18n();
  const { t, f } = i18n;
  const today = todayISO();
  const [rows, accounts, banks] = await Promise.all([fetchLoans(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today), fetchBanks(supabase)]);
  const editing = rows.find((l) => l.id === edit) ?? null;
  const open = rows.filter((l) => !l.closed_on);
  const total = open.reduce((s, l) => s + loanSummary(l).remainingPrincipal * (l.fx_rate ?? 1), 0);
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <DefHead title={t("nav.loans")} addLabel={t("loans.add")} addHref="?yeni=1" meta={open.length ? t("loans.remainingPrincipal", { amount: f.money(total) }) : null} />
        {rows.length ? null : <p className="text-sm text-muted">{t("loans.empty")}</p>}
      </section>
      {rows.length ? (
        <FaceGrid>
          {rows.map((l, i) => (
            <FaceCard key={l.id} index={i} face={loanFace(l, banks, i18n)}>
              {l.closed_on ? null : <Link href={`/transfer?to=loan:${l.id}`} className={faceButton}>{t("loans.payInstallment")}</Link>}
              <Link href={`?edit=${l.id}`} scroll={false} aria-label={t("common.editTitle", { name: l.name })} className={faceButton}>{t("common.edit")}</Link>
            </FaceCard>
          ))}
        </FaceGrid>
      ) : null}
      {editing || yeni ? (
        <FormDrawer closeHref="/loans" label={editing ? t("common.editTitle", { name: editing.name }) : t("loans.addTitle")}>
          <LoanForm key={editing?.id ?? "new"} budgetId={budget.id} today={today} accounts={accounts} editing={editing} />
        </FormDrawer>
      ) : null}
    </>
  );
}
