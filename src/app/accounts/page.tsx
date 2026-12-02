import { accountKindLabel, fetchAccounts, fetchCashFlow, fetchLiquidity, fetchTransferTargets } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { CashFlowTable } from "@/components/cash-flow";
import { PageShell } from "@/components/page-shell";
import { TransferPanel } from "@/components/transfer-panel";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { AccountForm } from "./account-form";

export const metadata: Metadata = { title: "Hesaplar · Savoop" };
const DAYS = 45;

export default function AccountsPage({ searchParams }: PageProps<"/accounts">) {
  return (
    <PageShell active="/accounts" title="Nakit ve vadesiz hesaplar" eyebrow="Bakiyeler ve nakit akışı">
      <Accounts searchParams={searchParams} />
    </PageShell>
  );
}

async function Accounts({ searchParams }: { searchParams: PageProps<"/accounts">["searchParams"] }) {
  const { edit } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, flow, liq, targets] = await Promise.all([
    fetchAccounts(supabase, budget.id, today), fetchCashFlow(supabase, budget.id, today, DAYS), fetchLiquidity(supabase, budget.id, today),
    fetchTransferTargets(supabase, budget.id, today),
  ]);
  const editing = rows.find((a) => a.id === edit) ?? null;
  return (
    <>
      <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Hesaplar</h2>
          {rows.length ? <span className={`text-sm font-semibold tabular-nums ${liq.balance < 0 ? "text-accent-text" : ""}`}>{money(liq.balance)}</span> : null}
        </div>
        {rows.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{a.name}</span>
                  <span className="text-xs text-muted">
                    {accountKindLabel[a.kind]}
                    {a.currency !== "TRY" ? ` · ${a.currency}` : ""}
                    {a.overdraft_limit > 0 ? ` · KMH ${money(a.overdraft_limit, a.currency)}` : ""}
                    {a.is_default ? " · varsayılan" : ""}
                    {a.balance_checked_on ? ` · ${shortDate(a.balance_checked_on)} güncellendi` : ""}
                  </span>
                </span>
                <span className="text-right">
                  <span className={`block text-sm font-semibold tabular-nums ${a.balance < 0 ? "text-accent-text" : ""}`}>{money(a.balance, a.currency)}</span>
                  {a.currency !== "TRY" && a.balance_base != null ? <span className="block text-xs text-muted tabular-nums">≈ {money(a.balance_base)}</span> : null}
                  {a.balance < 0 ? <span className="block text-xs text-accent-text">KMH kullanılıyor</span> : null}
                </span>
                <Link href={`?edit=${a.id}#duzenle`} className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">
                  Düzenle
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Vadesiz hesabını ve cüzdanındaki nakdi ekle; kart ödemesi, kira ve maaş bu hesaplardan düşer, eksiye düşeceğin gün önceden görünür.</p>
        )}
      </section>
      <AccountForm key={editing?.id ?? "new"} budgetId={budget.id} editing={editing} />
      {rows.length ? <TransferPanel targets={targets} today={today} /> : null}
      <CashFlowTable rows={flow} balance={liq.balance} limit={liq.overdraftLimit} days={DAYS} />
    </>
  );
}
