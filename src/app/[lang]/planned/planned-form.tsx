"use client";

import {
  addPlanned, BASE_CURRENCY, certaintyKey, deletePlanned, emptyPlannedForm, entryErrorMessage, plannedFormFrom, plannedKindKey,
  updatePlanned, validatePlanned, type AccountRow, type CardSummary, type PlannedCertainty, type PlannedForm as Form, type PlannedKind,
  type PlannedRow, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { Pills } from "@/components/pills";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";
import { accountSearchOptions } from "@/lib/account-options";
import { useI18n } from "@/i18n/client";

export function PlannedForm({ budgetId, accounts, cards, editing }: { budgetId: string; accounts: AccountRow[]; cards: CardSummary[]; editing?: PlannedRow | null }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? plannedFormFrom(editing) : emptyPlannedForm()));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const income = form.kind === "income";
  const bind = (k: "name" | "amount" | "dueDate" | "dueTime" | "note") => ({
    name: `planned-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/planned");
      else {
        setForm(emptyPlannedForm(form.kind));
        setMsg({ text: done, tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = validatePlanned(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => (editing ? updatePlanned(createClient(), editing.id, r.value) : addPlanned(createClient(), budgetId, r.value)), t("common.added", { name: r.value.name }));
  }

  const onCard = cards.some((c) => c.id === form.accountId);
  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("planned.addTitle")}</h2>
      {editing ? null : (
        <Pills<PlannedKind> legend={t("common.type")} name="planned-kind" value={form.kind}
          options={(["expense", "income"] as PlannedKind[]).map((k) => ({ value: k, label: t(plannedKindKey[k]) }))}
          onChange={(kind) => setForm((f) => ({ ...f, kind, accountId: kind === "income" && cards.some((c) => c.id === f.accountId) ? null : f.accountId }))} />
      )}
      <Pills<PlannedCertainty> legend={t("planned.howSure")} name="planned-certainty" value={form.certainty}
        options={(["expected", "possible"] as PlannedCertainty[]).map((k) => ({ value: k, label: t(certaintyKey[k]) }))}
        onChange={(certainty) => setForm((f) => ({ ...f, certainty }))} />
      <p className="-mt-2 text-xs text-muted">
        {form.certainty === "expected"
          ? t("planned.expectedHint")
          : t("planned.possibleHint")}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.name")} placeholder={income ? t("planned.incomePlaceholder") : t("planned.expensePlaceholder")} {...bind("name")} />
        <Field label={t(income ? "planned.expectedAmount" : "planned.estimatedAmount", { unit: fmt.currencySymbol(BASE_CURRENCY) })} placeholder={t("form.example", { value: fmt.number(5000) })} inputMode="decimal" {...bind("amount")} />
        <DateField label={t("form.date")} hint={t("planned.dateHint")} {...bind("dueDate")} />
        <TimeField label={t("form.timeOptional")} {...bind("dueTime")} />
        <SearchSelect
          name="planned-account" label={income ? t("planned.toAccount") : t("planned.fromAccount")} value={form.accountId ?? ""}
          options={accountSearchOptions(accounts, cards, { cards: !income, baseOnly: true }, t)} searchPlaceholder={t("form.searchAccountOrCard")}
          hint={onCard ? t("planned.onCardHint") : undefined}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
        <Field label={t("form.noteOptional")} {...bind("note")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        {editing ? <Link href="/planned" className="text-sm font-semibold text-primary">{t("common.cancel")}</Link> : null}
        {editing ? (
          <button type="button" disabled={busy} className="ms-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(t("deleteButton.confirm", { name: editing.name })) && run(() => deletePlanned(createClient(), editing.id), "")}>
            {t("common.delete")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
