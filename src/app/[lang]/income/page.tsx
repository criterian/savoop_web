import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { getI18n } from "@/i18n/server";

import { RecurringDefinitions } from "../recurring/definitions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.income")} · Savoop` };
}

export default async function IncomePage({ searchParams }: PageProps<"/[lang]/income">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/income" title={t("nav.income")} eyebrow={t("income.eyebrow")}>
      <Incomes searchParams={searchParams} />
    </PageShell>
  );
}

async function Incomes({ searchParams }: { searchParams: PageProps<"/[lang]/income">["searchParams"] }) {
  return <RecurringDefinitions params={await searchParams} scope="income" />;
}
