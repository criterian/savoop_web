import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageShell } from "@/components/page-shell";
import { getI18n } from "@/i18n/server";

import { RecurringDefinitions } from "./definitions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.recurring")} · Savoop` };
}

export default async function RecurringPage({ searchParams }: PageProps<"/[lang]/recurring">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/recurring" title={t("nav.recurring")} eyebrow={t("recurring.eyebrow")}>
      <Expenses searchParams={searchParams} />
    </PageShell>
  );
}

async function Expenses({ searchParams }: { searchParams: PageProps<"/[lang]/recurring">["searchParams"] }) {
  const params = await searchParams;
  // Eski bağlantılar: /recurring?yeni=gelir → Gelir tanımları
  if (params.yeni === "gelir") redirect("/income?yeni=gelir#duzenle");
  return <RecurringDefinitions params={params} scope="expense" />;
}
