import { fetchStatements, fetchTransferTargets } from "@savoop/core";
import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { TransferPanel } from "@/components/transfer-panel";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.transfer")} · Savoop` };
}

export default async function TransferPage({ searchParams }: PageProps<"/[lang]/transfer">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/transfer" title={t("nav.transfer")} eyebrow={t("transfer.eyebrow")}>
      <Transfer searchParams={searchParams} />
    </PageShell>
  );
}

async function Transfer({ searchParams }: { searchParams: PageProps<"/[lang]/transfer">["searchParams"] }) {
  const { to } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const { t } = await getI18n();
  const today = todayISO();
  const [targets, statements] = await Promise.all([fetchTransferTargets(supabase, budget.id, today), fetchStatements(supabase, budget.id, today)]);
  return (
    <>
      <TransferPanel targets={targets} statements={statements} today={today} initialTarget={typeof to === "string" ? to : null} />
      <p className="text-xs text-muted">
        {t("transfer.note")}
      </p>
    </>
  );
}
