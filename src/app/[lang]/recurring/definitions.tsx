import {
  BASE_CURRENCY, fetchAccounts, fetchCards, fetchOccurrences, fetchRecurring, intervalKey, monthlyEquivalent, occurrencePhaseKey,
  type I18n, type MessageKey, type RecurringInterval, type RecurringRow,
} from "@savoop/core";
import Link from "next/link";

import { DefHead } from "@/components/def-head";
import { DefTabs } from "@/components/def-tabs";
import { FormDrawer } from "@/components/form-drawer";
import { DeleteButton } from "@/components/delete-button";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getI18n } from "@/i18n/server";

import { OccurrenceActions } from "./occurrence-actions";
import { RecurringForm, type RecurringType } from "./recurring-form";

type Slot = "gelir" | "sabit" | "abonelik" | "fatura";
const slotType: Record<Slot, RecurringType> = { gelir: "income", sabit: "fixed_expense", abonelik: "subscription", fatura: "variable_expense" };

/** "her ayın 15'i · Bonus · karttan 3'ü çekilir · 4 ay kaldı · sıradaki 3 Oca" */
function detail(r: RecurringRow, { t, f }: I18n) {
  const day = f.ordinalDay(r.day_of_month);
  const when = r.interval_months > 1
    ? t(intervalKey[r.interval_months as RecurringInterval]).toLocaleLowerCase(f.tag)
    : t(r.kind === "variable_expense" ? "recurring.dueOn" : "recurring.everyMonthOn", { day });
  const parts = [...(r.currency !== BASE_CURRENCY ? [f.money(r.amount, r.currency)] : []), when, r.account_name ?? t("accounts.bankOrCash")];
  if (r.on_card && r.charge_day) parts.push(t("recurring.chargedOn", { day: f.ordinalDay(r.charge_day) }));
  if (r.months_count) parts.push(t(r.interval_months > 1 ? "recurring.timesLeft" : "recurring.monthsLeft", { count: r.remaining ?? 0 }));
  if (r.interval_months > 1 && r.kind !== "income") parts.push(t("recurring.monthlyEquivalent", { amount: f.money(monthlyEquivalent(r.amount, r.interval_months), r.currency) }));
  if (r.next_due) parts.push(t("recurring.next", { date: f.shortDate(r.next_due) }));
  return parts.join(" · ");
}

const foreign = (r: RecurringRow) => r.currency !== BASE_CURRENCY;
const monthly = (list: RecurringRow[]) => list.reduce((s, r) => s + monthlyEquivalent(r.next_amount ?? r.amount, r.interval_months), 0);

/** Gelir tanımları (scope="income", /income) ve gider tanımları (scope="expense", /recurring) aynı bileşeni paylaşır */
export async function RecurringDefinitions({ params, scope }: { params: Record<string, string | string[] | undefined>; scope: "income" | "expense" }) {
  const { edit, yeni, g } = params;
  const occTab = g === "hareket";
  const basePath = scope === "income" ? "/income" : "/recurring";
  const { supabase, budget } = await requireBudget();
  const i18n = await getI18n();
  const { t, f } = i18n;
  const today = todayISO();
  const [rows, cards, occurrences, accounts] = await Promise.all([
    fetchRecurring(supabase, budget.id, today), fetchCards(supabase, budget.id), fetchOccurrences(supabase, budget.id, today),
    fetchAccounts(supabase, budget.id, today),
  ]);
  const editing = rows.find((r) => r.id === edit && (r.kind === "income") === (scope === "income")) ?? null;
  const shownOccurrences = occurrences.filter((o) => (o.kind === "income") === (scope === "income"));
  const slot = typeof yeni === "string" && yeni in slotType ? (yeni as Slot) : null;
  const allGroups: { slot: Slot; title: MessageKey; add: MessageKey; list: RecurringRow[]; empty: MessageKey; sign?: string }[] = [
    { slot: "gelir", title: "recurring.group.income", add: "recurring.kind.income", list: rows.filter((r) => r.kind === "income"), sign: "+",
      empty: "recurring.empty.income" },
    { slot: "sabit", title: "recurring.group.fixed", add: "recurring.kind.fixed_expense", list: rows.filter((r) => r.kind === "fixed_expense" && !r.is_subscription),
      empty: "recurring.empty.fixed" },
    { slot: "abonelik", title: "recurring.group.subscription", add: "recurring.subscription", list: rows.filter((r) => r.is_subscription),
      empty: "recurring.empty.subscription" },
    { slot: "fatura", title: "recurring.group.bill", add: "recurring.kind.variable_expense", list: rows.filter((r) => r.kind === "variable_expense"), sign: "~",
      empty: "recurring.empty.bill" },
  ];
  const groups = allGroups.filter((g) => (g.slot === "gelir") === (scope === "income"));
  const form = editing || slot ? (
    <RecurringForm key={editing?.id ?? `new-${slot}`} budgetId={budget.id} editing={editing} cards={cards} accounts={accounts}
      initialType={slot ? slotType[slot] : scope === "income" ? "income" : "fixed_expense"} basePath={basePath}
      onlyTypes={scope === "income" ? ["income"] : ["fixed_expense", "subscription", "variable_expense"]}
      title={scope === "income" ? t("recurring.defineIncome") : t("recurring.defineExpense")} />
  ) : null;
  const defCount = groups.reduce((n, x) => n + x.list.length, 0);

  return (
    <>
      <DefTabs label={t("common.viewTabs")} tabs={[
        { href: basePath, label: scope === "income" ? t("nav.income") : t("nav.recurring"), count: defCount, active: !occTab },
        { href: "?g=hareket", label: scope === "income" ? t("recurring.tabIncomeOcc") : t("recurring.occ.expenseTitle"), count: shownOccurrences.length, active: occTab },
      ]} />
      {occTab ? null : groups.map((g) => (
        <div key={g.slot} className="contents">
          <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
            <DefHead title={t(g.title)} addLabel={t(g.add)} addHref={`?yeni=${g.slot}`}
              meta={g.list.length ? t("recurring.perMonth", { amount: `${g.sign === "~" || g.list.some(foreign) ? "~" : ""}${f.money(monthly(g.list))}` }) : null} />
            {g.list.length ? (
              <ul className="flex flex-col divide-y divide-line">
                {g.list.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-3">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-sm font-semibold">{r.name}</span>
                      <span className="text-xs text-muted">{detail(r, i18n)}</span>
                    </span>
                    <span className={`text-sm font-semibold tabular-nums ${r.kind === "income" ? "text-primary" : ""}`}>
                      {g.sign ?? (foreign(r) ? "~" : "")}{r.next_amount == null ? f.money(r.amount, r.currency) : f.money(r.next_amount)}
                    </span>
                    <Link href={`?edit=${r.id}`} className="min-h-9 self-start rounded-lg px-2 text-xs font-semibold leading-9 underline-offset-2 hover:underline text-primary">{t("common.edit")}</Link>
                    <DeleteButton kind="recurring" id={r.id} name={r.name} tone="muted" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">{t(g.empty)}</p>
            )}
          </section>
        </div>
      ))}
      {form ? (
        <FormDrawer closeHref={basePath} label={editing ? t("common.editTitle", { name: editing.name }) : scope === "income" ? t("recurring.defineIncome") : t("recurring.defineExpense")}>
          {form}
        </FormDrawer>
      ) : null}
      {occTab && !shownOccurrences.length ? <p className="text-sm text-muted">{t("common.nothingYet")}</p> : null}
      {occTab && shownOccurrences.length ? (
        <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">{scope === "income" ? t("recurring.occ.incomeTitle") : t("recurring.occ.expenseTitle")} · {t("recurring.occ.window", { past: 45, next: 35 })}</h2>
          <p className="text-xs text-muted">{scope === "income" ? t("recurring.occ.incomeHint") : t("recurring.occ.expenseHint")}</p>
          <ul className="flex flex-col divide-y divide-line">
            {shownOccurrences.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-alt text-sm font-semibold">{f.number(Number(o.due_date.slice(8)))}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className={`text-sm font-semibold ${o.phase === "skipped" ? "line-through opacity-60" : ""}`}>{o.name}</span>
                  <span className="text-xs text-muted">
                    <span className={`me-1 rounded-md px-1.5 py-0.5 font-semibold ${
                      o.phase === "done" ? "bg-primary-soft text-primary-strong" : o.phase === "overdue" ? "bg-accent-soft text-accent-text" : "bg-surface-alt"}`}>
                      {t(occurrencePhaseKey(o))}
                    </span>
                    {f.shortDate(o.due_date)}{o.account_name ? ` · ${o.account_name}` : ""}
                    {o.original_amount != null ? ` · ${f.money(o.original_amount, o.currency)}` : ""}
                    {o.actual_amount == null && o.expected_amount != null ? ` · ${t("recurring.occ.estimate", { amount: f.money(o.expected_amount) })}` : ""}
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
