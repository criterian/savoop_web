import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";

import { RecurringDefinitions } from "../recurring/definitions";

export const metadata: Metadata = { title: "Gelir tanımları · Savoop" };

export default function IncomePage({ searchParams }: PageProps<"/income">) {
  return (
    <PageShell active="/income" title="Gelir tanımları" eyebrow="Tanım · maaş, kira geliri gibi düzenli gelirler">
      <Incomes searchParams={searchParams} />
    </PageShell>
  );
}

async function Incomes({ searchParams }: { searchParams: PageProps<"/income">["searchParams"] }) {
  return <RecurringDefinitions params={await searchParams} scope="income" />;
}
