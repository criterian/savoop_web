import { dayOfMonth, fetchAccounts, fetchCards, fetchRecurring, intervalLabel, monthlyEquivalent, type RecurringRow } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { DeleteButton } from "@/components/delete-button";
import { PageShell } from "@/components/page-shell";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { RecurringForm } from "../recurring/recurring-form";

export const metadata: Metadata = { title: "Abonelik ve faturalar · Savoop" };

export default function BillsPage({ searchParams }: PageProps<"/bills">) {
  return (
    <PageShell active="/bills" title="Abonelik ve faturalar" eyebrow="Sabit ücretli abonelikler ve tutarı değişen faturalar">
      <Bills searchParams={searchParams} />
    </PageShell>
  );
}

/** "son ödeme 20'si · Bonus · karttan 3'ü çekilir · sıradaki 3 Oca" */
function detail(r: RecurringRow) {
  const day = dayOfMonth(r.day_of_month);
  const when = r.interval_months > 1 ? intervalLabel[r.interval_months].toLowerCase() : r.kind === "variable_expense" ? `son ödeme ${day}` : `her ayın ${day}`;
  const parts = [when, r.account_name ?? "Banka / nakit"];
  if (r.on_card && r.charge_day) parts.push(`karttan ${dayOfMonth(r.charge_day)} çekilir`);
  if (r.next_due) parts.push(`sıradaki ${shortDate(r.next_due)}`);
  return parts.join(" · ");
}

const monthly = (list: RecurringRow[]) => list.reduce((s, r) => s + monthlyEquivalent(r.next_amount ?? r.amount, r.interval_months), 0);

async function Bills({ searchParams }: { searchParams: PageProps<"/bills">["searchParams"] }) {
  const { edit, yeni } = await searchParams;
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, cards, accounts] = await Promise.all([
    fetchRecurring(supabase, budget.id, today), fetchCards(supabase, budget.id), fetchAccounts(supabase, budget.id, today),
  ]);
  const subs = rows.filter((r) => r.is_subscription);
  const bills = rows.filter((r) => r.kind === "variable_expense");
  const editing = [...subs, ...bills].find((r) => r.id === edit) ?? null;
  const initialType = yeni === "fatura" ? "variable_expense" : "subscription";

  const section = (title: string, list: RecurringRow[], empty: string, add: { label: string; href: string }, estimate = false) => (
    <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        {list.length ? <span className="text-sm text-muted tabular-nums">aylık {estimate ? "~" : ""}{money(monthly(list))}</span> : null}
      </div>
      {list.length ? (
        <ul className="flex flex-col divide-y divide-line">
          {list.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-semibold">{r.name}</span>
                <span className="text-xs text-muted">{detail(r)}</span>
              </span>
              <span className="text-sm font-semibold tabular-nums">{estimate ? "~" : ""}{money(r.next_amount ?? r.amount)}</span>
              <Link href={`?edit=${r.id}#duzenle`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">Düzenle</Link>
              <DeleteButton kind="recurring" id={r.id} name={r.name} tone="muted" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
      <Link href={add.href} className="mt-2 min-h-10 self-start rounded-full bg-primary-soft px-4 text-sm font-semibold leading-10 text-primary-strong hover:bg-primary hover:text-on-primary">
        {add.label}
      </Link>
    </section>
  );

  return (
    <>
      {section("Abonelikler", subs,
        "Netflix, Spotify, iCloud gibi her ay aynı ücreti ödediğin abonelikleri ekle; hangi karttan çekildiğini seç, ekstreye kendiliğinden girsin.",
        { label: "+ Abonelik", href: "?yeni=abonelik#duzenle" })}
      {section("Faturalar", bills,
        "Elektrik, su, doğalgaz, internet gibi tutarı her ay değişen faturaları ekle. Gerçek tutarları girdikçe tahmin son 3 ayın ortalamasına döner.",
        { label: "+ Fatura", href: "?yeni=fatura#duzenle" }, true)}
      <RecurringForm
        key={editing?.id ?? `new-${initialType}`} budgetId={budget.id} editing={editing} cards={cards} accounts={accounts}
        initialType={initialType} onlyTypes={["subscription", "variable_expense"]} basePath="/bills" title="Abonelik ya da fatura ekle"
      />
    </>
  );
}
