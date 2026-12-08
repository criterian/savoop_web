"use client";

import { entryErrorMessage, updateBudgetSettings, validateBudgetSettings, type BudgetSettingsForm, type FieldErrors } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

/** Bütçe adı ve ay devir günü */
export function BudgetForm({ budgetId, name, periodStartDay }: { budgetId: string; name: string; periodStartDay: number }) {
  const router = useRouter();
  const { t } = useI18n();
  const [form, setForm] = useState<BudgetSettingsForm>({ name, periodStartDay: String(periodStartDay) });
  const [errors, setErrors] = useState<FieldErrors<keyof BudgetSettingsForm>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const changed = form.name.trim() !== name || form.periodStartDay.trim() !== String(periodStartDay);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateBudgetSettings(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      await updateBudgetSettings(createClient(), budgetId, r.value.name, r.value.periodStartDay);
      setMsg({ text: t("common.saved"), tone: "info" });
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{t("settings.budget.formTitle")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("onboarding.name")} name="budget-name" value={form.name} error={errors.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        <Field label={t("onboarding.day")} name="budget-day" inputMode="numeric" maxLength={2} value={form.periodStartDay} error={errors.periodStartDay}
          hint={t("settings.budget.dayHint")}
          onChange={(e) => setForm((f) => ({ ...f, periodStartDay: e.target.value }))} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Button type="submit" busy={busy} disabled={!changed}>{t("common.save")}</Button>
      </div>
    </form>
  );
}
