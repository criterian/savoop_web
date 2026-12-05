import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageShell } from "@/components/page-shell";

import { RecurringDefinitions } from "./definitions";

export const metadata: Metadata = { title: "Gider tanımları · Savoop" };

export default function RecurringPage({ searchParams }: PageProps<"/recurring">) {
  return (
    <PageShell active="/recurring" title="Gider tanımları" eyebrow="Tanım · sabit giderler, abonelikler ve faturalar">
      <Expenses searchParams={searchParams} />
    </PageShell>
  );
}

async function Expenses({ searchParams }: { searchParams: PageProps<"/recurring">["searchParams"] }) {
  const params = await searchParams;
  // Eski bağlantılar: /recurring?yeni=gelir → Gelir tanımları
  if (params.yeni === "gelir") redirect("/income?yeni=gelir#duzenle");
  return <RecurringDefinitions params={params} scope="expense" />;
}
