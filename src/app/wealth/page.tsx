import {
  fetchAccounts, fetchDeposits, fetchGoals, fetchHoldings, fetchMarketRates, fetchNetWorth, goalProgress, holdingGain, holdingKindLabel, holdingValue,
  netWorthLabel,
} from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DefHead } from "@/components/def-head";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { DepositForm } from "./deposit-form";
import { DepositMature } from "./deposit-mature";
import { GoalForm } from "./goal-form";
import { HoldingForm } from "./holding-form";
import { HoldingPrice } from "./holding-price";

export const metadata: Metadata = { title: "Birikim ve varlıklar · Savoop" };

export default function WealthPage({ searchParams }: PageProps<"/wealth">) {
  return (
    <PageShell active="/wealth" title="Birikim ve varlıklar" eyebrow="Vadeli, döviz, altın, hedefler ve net varlık">
      <Wealth searchParams={searchParams} />
    </PageShell>
  );
}

const pct = (r: number) => `%${(Math.round(r * 10000) / 100).toLocaleString("tr-TR")}`;
const card = "flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5";
const editLink = "min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline";

async function Wealth({ searchParams }: { searchParams: PageProps<"/wealth">["searchParams"] }) {
  const { edit, yeni } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [nw, deposits, holdings, goals, accounts, rates] = await Promise.all([
    fetchNetWorth(supabase, budget.id, today), fetchDeposits(supabase, budget.id, today), fetchHoldings(supabase, budget.id),
    fetchGoals(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today), fetchMarketRates(supabase),
  ]);
  const ticker = rates.filter((r) => ["USD", "EUR", "GBP", "GRAM", "CEYREK"].includes(r.code));
  const [editKind, editId] = typeof edit === "string" ? edit.split(":") : [];
  const editingDeposit = editKind === "deposit" ? deposits.find((d) => d.id === editId) ?? null : null;
  const editingHolding = editKind === "holding" ? holdings.find((h) => h.id === editId) ?? null : null;
  const editingGoal = editKind === "goal" ? goals.find((g) => g.id === editId) ?? null : null;
  const goalAccounts = [
    ...accounts.map((a) => ({ id: a.id, name: a.name })),
    ...deposits.map((d) => ({ id: d.id, name: d.name })),
  ];
  const holdingsTotal = holdings.reduce((s, h) => s + holdingValue(h), 0);

  return (
    <>
      <section className={`${card} gap-3`}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">Net varlık</h2>
          <span className={`font-display text-2xl font-semibold tabular-nums ${nw.total < 0 ? "text-accent-text" : "text-primary"}`}>{money(nw.total)}</span>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
          {nw.parts.filter((p) => p.amount !== 0).map((p) => (
            <div key={p.part} className="flex justify-between gap-2">
              <dt className="text-muted">{netWorthLabel[p.part]}</dt>
              <dd className={`tabular-nums ${p.amount < 0 ? "text-accent-text" : ""}`}>{money(p.amount)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted">
          Varlıklar {money(nw.assets)} · borçlar {money(Math.abs(nw.liabilities))}. Kart borcuna kesilmiş ekstrelerin kalanı ile henüz kesilmemiş harcama ve taksitler girer; döviz ve altın son girdiğin fiyatla hesaplanır.
        </p>
      </section>

      <section className={card}>
        <DefHead title="Vadeli hesaplar" addLabel="Vadeli hesap" addHref="?yeni=vadeli#vadeli" />
        {deposits.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {deposits.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-semibold">{d.name}</span>
                  <span className="text-xs text-muted">
                    Yıllık {pct(d.deposit_rate)}{d.withholding_rate ? ` · stopaj ${pct(d.withholding_rate)}` : ""} · vade {shortDate(d.deposit_end)}
                    {d.days_left ? ` (${d.days_left} gün)` : " · vadesi geldi"} · beklenen net faiz {money(d.expected_interest, d.currency)}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-semibold tabular-nums">{money(d.balance, d.currency)}</span>
                  {d.currency !== "TRY" && d.balance_base != null ? <span className="block text-xs text-muted tabular-nums">≈ {money(d.balance_base)}</span> : null}
                </span>
                <DepositMature deposit={d} accounts={accounts} today={today} />
                <Link href={`?edit=deposit:${d.id}#vadeli`} className={editLink}>Düzenle</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">Vadeli hesabını ekle; vade sonunda beklenen net faiz hesaplanır, vade günü hatırlatılır ve faiz işlenince yenileyebilir ya da vadesize aktarabilirsin.</p>
        )}
      </section>
      {editingDeposit || yeni === "vadeli" ? <DepositForm key={editingDeposit?.id ?? "new-deposit"} budgetId={budget.id} today={today} accounts={accounts} editing={editingDeposit} /> : null}

      <section className={card}>
        <DefHead title="Döviz, altın ve yatırımlar" addLabel="Döviz / altın" addHref="?yeni=varlik#varlik"
          meta={holdings.length ? `Toplam ${money(holdingsTotal)}` : null} />
        {ticker.length ? (
          <p className="text-xs text-muted tabular-nums">
            {ticker.map((r) => `${r.code === "GRAM" ? "Gram altın" : r.code === "CEYREK" ? "Çeyrek" : r.code} ${r.price.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ₺`).join(" · ")}
          </p>
        ) : null}
        {holdings.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {holdings.map((h) => {
              const gain = holdingGain(h);
              return (
                <li key={h.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{h.name}</span>
                    <span className="text-xs text-muted">
                      {holdingKindLabel[h.kind]} · {h.quantity.toLocaleString("tr-TR")} {h.unit} × {h.unit_price.toLocaleString("tr-TR")} ₺ · {h.price_code ? "otomatik" : "elle"}, {shortDate(h.price_on)}
                      {gain != null ? <span className={gain < 0 ? "text-accent-text" : "text-primary"}> · {gain >= 0 ? "+" : ""}{money(gain)}</span> : null}
                    </span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{money(holdingValue(h))}</span>
                  {h.price_code ? null : <HoldingPrice holding={h} />}
                  <Link href={`?edit=holding:${h.id}#varlik`} className={editLink}>Düzenle</Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Elindeki dövizi, altını, hisse ya da fonu ekle. Döviz ve altının fiyatı saatte bir otomatik güncellenir; hisse ve fonda fiyatı sen girersin.</p>
        )}
      </section>
      {editingHolding || yeni === "varlik" ? <HoldingForm key={editingHolding?.id ?? "new-holding"} budgetId={budget.id} editing={editingHolding} rates={rates} /> : null}

      <section className={card}>
        <DefHead title="Birikim hedefleri" addLabel="Hedef" addHref="?yeni=hedef#hedef" />
        {goals.length ? (
          <ul className="flex flex-col gap-4 py-2">
            {goals.map((g) => {
              const done = g.current_amount >= g.target_amount;
              return (
                <li key={g.id} className="flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold">{g.name}</span>
                    <span className="tabular-nums">{money(g.current_amount)} <span className="text-muted">/ {money(g.target_amount)}</span></span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-alt">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${goalProgress(g) * 100}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                    <span>
                      {done ? "Hedefe ulaştın" : g.monthly_needed != null
                        ? `${shortDate(g.target_date!)} için ayda ${money(g.monthly_needed)} biriktirmen gerek`
                        : g.target_date ? `${shortDate(g.target_date)}` : "Tarih yok"}
                      {g.account_name ? ` · ${g.account_name} bakiyesinden` : ""}
                    </span>
                    <Link href={`?edit=goal:${g.id}#hedef`} className={editLink}>Düzenle</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Tatil, araba, acil durum fonu gibi bir hedef koy; bir hesaba bağlarsan ilerleme o hesabın bakiyesinden izlenir ve her ay ne kadar ayırman gerektiği hesaplanır.</p>
        )}
      </section>
      {editingGoal || yeni === "hedef" ? <GoalForm key={editingGoal?.id ?? "new-goal"} budgetId={budget.id} accounts={goalAccounts} editing={editingGoal} /> : null}
    </>
  );
}
