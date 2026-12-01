import { fetchTransferTargets } from "@savoop/core";
import type { Metadata } from "next";

import { PageShell } from "@/components/page-shell";
import { TransferPanel } from "@/components/transfer-panel";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";

export const metadata: Metadata = { title: "Transfer / ödeme · Savoop" };

export default function TransferPage({ searchParams }: PageProps<"/transfer">) {
  return (
    <PageShell active="/transfer" title="Transfer / ödeme" eyebrow="Hesaplar, kartlar, krediler ve kişiler arası">
      <Transfer searchParams={searchParams} />
    </PageShell>
  );
}

async function Transfer({ searchParams }: { searchParams: PageProps<"/transfer">["searchParams"] }) {
  const { to } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const targets = await fetchTransferTargets(supabase, budget.id, today);
  return (
    <>
      <TransferPanel targets={targets} today={today} initialTarget={typeof to === "string" ? to : null} />
      <p className="text-xs text-muted">
        Hesaplar arası: nakit çekme, vadeliye para yatırma gibi. Kart: ödeme kartın ödenmemiş ekstrelerine dağıtılır.
        Kredi: sıradaki taksit seçtiğin hesaptan ödendi olarak işaretlenir. Kişi: borcuna ödeme işlenir.
      </p>
    </>
  );
}
