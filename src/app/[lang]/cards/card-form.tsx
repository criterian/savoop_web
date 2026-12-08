"use client";

import { addCard, cardFormFrom, emptyCardForm, entryErrorMessage, updateCard, validateCard, type CardForm as Form, type CardSummary, type FieldErrors } from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

export function CardForm({ budgetId, editing }: { budgetId: string; editing?: CardSummary | null }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? cardFormFrom(editing) : emptyCardForm));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: keyof Form) => ({
    name: `card-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateCard(form);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await updateCard(createClient(), editing.id, r.value);
        router.push("/cards");
      } else {
        await addCard(createClient(), budgetId, r.value);
        setForm(emptyCardForm);
        setMsg({ text: t("common.added", { name: r.value.name }), tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("cards.addTitle")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("cards.form.name")} placeholder={t("cards.form.namePlaceholder")} {...bind("name")} />
        <Field
          label={t("recurring.form.bill.day")} placeholder="1–31" inputMode="numeric" maxLength={2} {...bind("dueDay")}
          hint={t("cards.form.dueHint")}
        />
        <Field label={t("cards.form.cutDay")} placeholder={t("cards.form.cutDayPlaceholder")} inputMode="numeric" maxLength={2} {...bind("statementDay")} />
        <Field label={t("cards.form.limit")} placeholder={t("form.example", { value: fmt.number(80000) })} inputMode="decimal" {...bind("creditLimit")} />
        <Field label={t("cards.form.last4")} placeholder={t("form.example", { value: "4321" })} inputMode="numeric" maxLength={4} {...bind("last4")} />
        <Field label={t("cards.form.minRate")} placeholder={t("cards.form.minRatePlaceholder")} inputMode="decimal" maxLength={5} {...bind("minRate")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editing ? <Notice>{t("cards.form.editNotice")}</Notice> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>{editing ? t("common.save") : t("cards.form.save")}</Button>
        <Link href="/cards" scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </form>
  );
}
