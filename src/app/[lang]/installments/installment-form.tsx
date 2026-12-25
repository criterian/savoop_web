"use client";

import {
  addInstallmentPlan, cardDebtChoice, emptyInstallmentForm, entryErrorMessage, fetchCardDebts, installmentFormFrom, ongoingLeft, parseAmount, parseDateTR, updateInstallmentPlan,
  validateInstallment, type CardDebt, type InstallmentForm as Form, type InstallmentRow, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useAutoTime } from "@/lib/use-auto-time";
import { Pills } from "@/components/pills";
import { SearchSelect } from "@/components/search-select";
import { useI18n } from "@/i18n/client";

export function InstallmentForm({
  budgetId, today, cards, debts, editing,
}: { debts: Record<string, CardDebt>; budgetId: string; today: string; cards: { id: string; name: string }[]; editing?: InstallmentRow | null }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const initial = (time = "") => (editing ? installmentFormFrom(editing) : emptyInstallmentForm(today, cards.length === 1 ? cards[0].id : null, time));
  const [form, setForm] = useState<Form>(() => initial());
  const freshTime = useAutoTime(!editing, (next) => setForm((f) => ({ ...f, purchaseTime: next(f.purchaseTime) })));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "description" | "amount" | "count" | "purchaseDate" | "purchaseTime" | "deferCycles" | "currentSeq") => ({
    name: `inst-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });

  const amt = parseAmount(form.amount);
  const n = Number(form.count);
  const preview = amt && n >= 1 && n <= 60 ? (form.amountMode === "total" ? `${fmt.number(n)} × ${fmt.money(amt / n)}` : t("common.totalAmount", { amount: fmt.money(amt * n) })) : null;

  const debt = form.cardId ? debts[form.cardId] : undefined;
  const inDebt = cardDebtChoice(form, parseDateTR(form.purchaseDate), debt);
  const left = ongoingLeft(form);

  async function submit(e: FormEvent) {
    e.preventDefault();
    let r = validateInstallment(form, debt);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      // Form açıkken karta borç girilmiş olabilir: kullanıcı seçmediyse karar güncel borca göre verilir
      if (form.inCardDebt === null) r = validateInstallment(form, (await fetchCardDebts(createClient(), budgetId, today))[r.value.cardId]);
      if (!r.ok) return;
      if (editing) {
        await updateInstallmentPlan(createClient(), editing.id, r.value);
        router.push("/installments");
      } else {
        await addInstallmentPlan(createClient(), budgetId, r.value);
        setForm(initial(freshTime()));
        setMsg({ text: t("common.added", { name: r.value.description }), tone: "info" });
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
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.description }) : t("installments.addTitle")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <SearchSelect
          name="inst-card" label={t("cards.add")} value={form.cardId ?? ""} placeholder={t("installments.chooseCard")} searchPlaceholder={t("installments.searchCard")} error={errors.cardId}
          options={cards.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(v) => setForm((f) => ({ ...f, cardId: v || null }))}
        />
        <Field label={t("installments.what")} placeholder={t("installments.whatPlaceholder")} {...bind("description")} />
        <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
          <legend className="mb-1.5 text-sm font-semibold">{t("installments.amountMode")}</legend>
          <div className="flex flex-wrap gap-2">
            {([["total", "installments.total"], ["monthly", "installments.monthly"]] as const).map(([v, l]) => (
              <label key={v} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.amountMode === v ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
                <input type="radio" name="inst-mode" value={v} checked={form.amountMode === v} className="sr-only" onChange={() => setForm((f) => ({ ...f, amountMode: v }))} />
                {t(l)}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={t("form.withUnit", { label: t(form.amountMode === "total" ? "installments.total" : "installments.monthly"), unit: fmt.currencySymbol("TRY") })} placeholder={t("form.example", { value: fmt.number(22050) })} inputMode="decimal" {...bind("amount")} />
        <Field label={t("installments.count")} placeholder={t("form.example", { value: fmt.number(9) })} inputMode="numeric" maxLength={2} hint={preview ?? undefined} {...bind("count")} />
        <div className="sm:col-span-2">
          <Pills
            legend={t("installments.timing")} name="inst-timing" value={form.timing}
            options={[{ value: "new", label: t("installments.timingNew") }, { value: "ongoing", label: t("installments.timingOngoing") }]}
            onChange={(timing) => setForm((f) => ({ ...f, timing }))}
          />
        </div>
        {form.timing === "ongoing" ? (
          <Field
            label={t("installments.currentSeq")} placeholder={t("form.example", { value: fmt.number(3) })} inputMode="numeric" maxLength={2} {...bind("currentSeq")}
            hint={left ? t("installments.left", { amount: `${fmt.number(left.count)} × ${fmt.money(left.per)} = ${fmt.money(left.total)}` }) : t("installments.currentSeqHint")}
          />
        ) : (
          <>
            <DateField label={t("installments.date")} hint={t("installments.dateHint")} {...bind("purchaseDate")} />
            <TimeField label={t("form.timeOptional")} {...bind("purchaseTime")} />
            <Field label={t("installments.defer")} placeholder={t("form.example", { value: fmt.number(3) })} inputMode="numeric" maxLength={2} {...bind("deferCycles")} />
          </>
        )}
        {inDebt.ask ? (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-surface-alt p-3 sm:col-span-2">
            <input type="checkbox" name="inst-in-debt" className="mt-1" checked={inDebt.on} onChange={(e) => setForm((f) => ({ ...f, inCardDebt: e.target.checked }))} />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold">{t("installments.inCardDebt")}</span>
              <span className="text-xs text-muted">{t("installments.inCardDebtHint")}</span>
            </span>
          </label>
        ) : null}
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editing ? <Notice>{t("installments.editNotice")}</Notice> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        {editing ? <Link href="/installments" className="text-sm font-semibold text-primary">{t("common.cancel")}</Link> : null}
      </div>
    </form>
  );
}
