import {
  dayOfMonth, fetchAccounts, fetchCards, fetchOccurrences, fetchRecurring, intervalLabel, monthlyEquivalent, occurrencePhaseLabel,
  type RecurringRow,
} from "@savoop/core";
import Link from "next/link";

import { DefHead } from "@/components/def-head";
import { DeleteButton } from "@/components/delete-button";
import { requireBudget } from "@/lib/data";
import { money, shortDate, todayISO } from "@/lib/format";

import { OccurrenceActions } from "./occurrence-actions";
import { RecurringForm, type RecurringType } from "./recurring-form";

type Slot = "gelir" | "sabit" | "abonelik" | "fatura";
const slotType: Record<Slot, RecurringType> = { gelir: "income", sabit: "fixed_expense", abonelik: "subscription", fatura: "variable_expense" };

/** "her ayın 15'i · Bonus · karttan 3'ü çekilir · 4 ay kaldı · sıradaki 3 Oca" */
function detail(r: RecurringRow) {
  const day = dayOfMonth(r.day_of_month);
  const when = r.interval_months > 1 ? intervalLabel[r.interval_months].toLowerCase() : r.kind === "variable_expense" ? `son ödeme ${day}` : `her ayın ${day}`;
  const parts = [when, r.account_name ?? "Banka / nakit"];
  if (r.on_card && r.charge_day) parts.push(`karttan ${dayOfMonth(r.charge_day)} çekilir`);
  if (r.months_count) parts.push(`${r.remaining} ${r.interval_months > 1 ? "kez" : "ay"} kaldı`);
  if (r.interval_months > 1 && r.kind !== "income") parts.push(`aylık karşılığı ${money(monthlyEquivalent(r.amount, r.interval_months))}`);
  if (r.next_due) parts.push(`sıradaki ${shortDate(r.next_due)}`);
  return parts.join(" · ");
}

const monthly = (list: RecurringRow[]) => list.reduce((s, r) => s + monthlyEquivalent(r.next_amount ?? r.amount, r.interval_months), 0);

/** Gelir tanımları (scope="income", /income) ve gider tanımları (scope="expense", /recurring) aynı bileşeni paylaşır */
export async function RecurringDefinitions({ params, scope }: { params: Record<string, string | string[] | undefined>; scope: "income" | "expense" }) {
  const { edit, yeni } = params;
  const basePath = scope === "income" ? "/income" : "/recurring";
  const { supabase, budget } = await requireBudget();
  const today = todayISO();
  const [rows, cards, occurrences, accounts] = await Promise.all([
    fetchRecurring(supabase, budget.id, today), fetchCards(supabase, budget.id), fetchOccurrences(supabase, budget.id, today),
    fetchAccounts(supabase, budget.id, today),
  ]);
  const editing = rows.find((r) => r.id === edit && (r.kind === "income") === (scope === "income")) ?? null;
  const shownOccurrences = occurrences.filter((o) => (o.kind === "income") === (scope === "income"));
  const slot = typeof yeni === "string" && yeni in slotType ? (yeni as Slot) : null;
  const allGroups: { slot: Slot; title: string; add: string; list: RecurringRow[]; empty: string; sign?: string }[] = [
    { slot: "gelir", title: "Düzenli gelirler", add: "Gelir", list: rows.filter((r) => r.kind === "income"), sign: "+",
      empty: "Maaş, kira geliri, burs gibi düzenli gelirlerini ekle; dönem sonu tahmini bunlara göre hesaplanır." },
    { slot: "sabit", title: "Sabit giderler", add: "Sabit gider", list: rows.filter((r) => r.kind === "fixed_expense" && !r.is_subscription),
      empty: "Kira, aidat, okul taksiti gibi her ay aynı tutarı; kasko, MTV, emlak vergisi gibi yılda bir ya da birkaç kez ödediklerini ekle." },
    { slot: "abonelik", title: "Abonelikler", add: "Abonelik", list: rows.filter((r) => r.is_subscription),
      empty: "Netflix, Spotify, iCloud gibi her ay aynı ücreti ödediğin abonelikleri ekle; hangi karttan çekildiğini seç, ekstreye kendiliğinden girsin." },
    { slot: "fatura", title: "Faturalar", add: "Fatura", list: rows.filter((r) => r.kind === "variable_expense"), sign: "~",
      empty: "Elektrik, su, doğalgaz, internet gibi tutarı her ay değişen faturaları ekle. Gerçek tutarları girdikçe tahmin son 3 ayın ortalamasına döner." },
  ];
  const groups = allGroups.filter((g) => (g.slot === "gelir") === (scope === "income"));
  const form = editing || slot ? (
    <RecurringForm key={editing?.id ?? `new-${slot}`} budgetId={budget.id} editing={editing} cards={cards} accounts={accounts}
      initialType={slot ? slotType[slot] : scope === "income" ? "income" : "fixed_expense"} basePath={basePath}
      onlyTypes={scope === "income" ? ["income"] : ["fixed_expense", "subscription", "variable_expense"]}
      title={scope === "income" ? "Gelir tanımla" : "Gider tanımla"} />
  ) : null;
  const formSlot = editing ? null : slot;

  return (
    <>
      {groups.map((g) => (
        <div key={g.slot} className="contents">
          <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
            <DefHead title={g.title} addLabel={g.add} addHref={`?yeni=${g.slot}#duzenle`}
              meta={g.list.length ? `aylık ${g.sign === "~" ? "~" : ""}${money(monthly(g.list))}` : null} />
            {g.list.length ? (
              <ul className="flex flex-col divide-y divide-line">
                {g.list.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-3">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold">{r.name}</span>
                      <span className="text-xs text-muted">{detail(r)}</span>
                    </span>
                    <span className={`text-sm font-semibold tabular-nums ${r.kind === "income" ? "text-primary" : ""}`}>
                      {g.sign ?? ""}{money(r.next_amount ?? r.amount)}
                    </span>
                    <Link href={`?edit=${r.id}#duzenle`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 underline-offset-2 hover:underline text-primary">Düzenle</Link>
                    <DeleteButton kind="recurring" id={r.id} name={r.name} tone="muted" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">{g.empty}</p>
            )}
          </section>
          {/* Form, açıldığı bölümün hemen altında */}
          {formSlot === g.slot || (editing && g.list.some((r) => r.id === editing.id)) ? form : null}
        </div>
      ))}
      {shownOccurrences.length ? (
        <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">{scope === "income" ? "Gelen ve beklenen gelirler" : "Ödemeler"} · son 45 gün, önümüzdeki 35 gün</h2>
          <p className="text-xs text-muted">{scope === "income" ? "Gelir yattığında tutarını yaz ve kaydet." : "Gelen faturanın tutarını yaz ve kaydet; değişken faturalarda sonraki ayların tahmini buna göre güncellenir."}</p>
          <ul className="flex flex-col divide-y divide-line">
            {shownOccurrences.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-alt text-sm font-semibold">{Number(o.due_date.slice(8))}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className={`text-sm font-semibold ${o.phase === "skipped" ? "line-through opacity-60" : ""}`}>{o.name}</span>
                  <span className="text-xs text-muted">
                    <span className={`mr-1 rounded-md px-1.5 py-0.5 font-semibold ${
                      o.phase === "done" ? "bg-primary-soft text-primary-strong" : o.phase === "overdue" ? "bg-accent-soft text-accent-text" : "bg-surface-alt"}`}>
                      {occurrencePhaseLabel(o)}
                    </span>
                    {shortDate(o.due_date)}{o.account_name ? ` · ${o.account_name}` : ""}
                    {o.actual_amount == null && o.expected_amount != null ? ` · tahmin ${money(o.expected_amount)}` : ""}
                  </span>
                </span>
                <OccurrenceActions o={o} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
