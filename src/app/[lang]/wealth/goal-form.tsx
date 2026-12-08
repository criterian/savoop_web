"use client";

import {
  deleteGoal, emptyGoalForm, entryErrorMessage, goalFormFrom, saveGoal, validateGoal, type GoalForm as Form, type GoalRow, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";
import { useI18n } from "@/i18n/client";

export function GoalForm({ budgetId, accounts, editing }: { budgetId: string; accounts: { id: string; name: string }[]; editing?: GoalRow | null }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? goalFormFrom(editing) : emptyGoalForm()));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "name" | "target" | "targetDate" | "saved" | "note") => ({
    name: `goal-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/wealth");
      else {
        setForm(emptyGoalForm());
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
    const r = validateGoal(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => saveGoal(createClient(), budgetId, r.value, editing?.id), t("wealth.goals.added", { name: r.value.name }));
  }

  return (
    <form id="hedef" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("wealth.goals.addTitle")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("wealth.goals.add")} placeholder={t("wealth.goals.namePlaceholder")} {...bind("name")} />
        <Field label={t("wealth.goals.target", { unit: fmt.currencySymbol("TRY") })} placeholder={t("rates.alert.example", { value: fmt.number(50000) })} inputMode="decimal" {...bind("target")} />
        <DateField label={t("wealth.goals.date")} hint={t("wealth.goals.dateHint")} {...bind("targetDate")} />
        <SearchSelect
          name="goal-account" label={t("wealth.goals.account")} value={form.accountId ?? ""} searchPlaceholder={t("wealth.deposits.searchAccount")}
          options={[{ value: "", label: t("wealth.goals.noAccount") }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
        {form.accountId ? null : <Field label={t("wealth.goals.saved", { unit: fmt.currencySymbol("TRY") })} placeholder={t("rates.alert.example", { value: fmt.number(5000) })} inputMode="decimal" {...bind("saved")} />}
        <Field label={t("wealth.noteOptional")} {...bind("note")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href="/wealth" scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
        {editing ? (
          <button type="button" disabled={busy} className="ms-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(t("wealth.goals.confirmDelete", { name: editing.name })) && run(() => deleteGoal(createClient(), editing.id), "")}>
            {t("common.delete")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
