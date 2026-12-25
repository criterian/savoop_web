"use client";

import {
  emptyRefundForm, entryErrorMessage, refundTransaction, validateRefund, type RefundForm as Form, type TransactionRow, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useAutoTime } from "@/lib/use-auto-time";
import { useI18n } from "@/i18n/client";

/** Harcamanın üzerinden iade: tamamı ya da bir kısmı, harcamanın hesabına / kartına geri yazılır */
export function RefundForm({ expense, today }: { expense: TransactionRow; today: string }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => emptyRefundForm(today));
  useAutoTime(true, (next) => setForm((f) => ({ ...f, occurredTime: next(f.occurredTime) })));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const cur = expense.currency;
  const left = expense.refundable;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateRefund(form, left, expense.occurred_on);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      await refundTransaction(createClient(), expense.id, r.value);
      router.push("/spending");
      router.refresh();
    } catch (err) {
      setMsg(t.msg(entryErrorMessage(err)));
      setBusy(false);
    }
  }

  return (
    <form id="iade" onSubmit={submit} noValidate className="flex scroll-mt-24 flex-col gap-4 rounded-2xl border border-primary bg-surface p-5">
      <h2 className="text-sm font-semibold">{t("spending.refund")}</h2>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-background p-4">
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold">{expense.description ?? expense.category ?? t("entry.kind.expense")}</span>
          <span className="text-xs text-muted">
            {fmt.shortDate(expense.occurred_on)} · {expense.account}{expense.category && expense.description ? ` · ${expense.category}` : ""}
          </span>
        </span>
        <span className="flex flex-col items-end text-sm tabular-nums">
          <span className="font-semibold">{fmt.money(expense.original_amount, cur)}</span>
          {expense.refunded ? <span className="text-xs text-primary">{t("spending.refunded", { amount: `+${fmt.money(expense.refunded, cur)}` })}</span> : null}
        </span>
      </div>
      <div role="radiogroup" aria-label={t("refund.howMuch")} className="flex flex-wrap gap-2">
        {([["full", expense.refunded ? t("refund.allRemaining") : t("refund.all")], ["partial", t("refund.part")]] as const).map(([v, l]) => (
          <label key={v} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.mode === v ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
            <input type="radio" name="refund-mode" value={v} checked={form.mode === v} className="sr-only" onChange={() => setForm((f) => ({ ...f, mode: v }))} />
            {l}
          </label>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {form.mode === "partial" ? (
          <Field label={t("refund.amount", { max: fmt.money(left, cur) })} name="refund-amount" placeholder={t("form.example", { value: fmt.number(600) })} inputMode="decimal" autoFocus
            value={form.amount} error={errors.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
        ) : (
          <p className="self-end rounded-xl bg-primary-soft p-3 text-sm text-primary-strong">{t("refund.fullNote", { amount: fmt.money(left, cur), account: expense.account })}</p>
        )}
        <DateField label={t("refund.date")} name="refund-date" value={form.occurredOn} error={errors.occurredOn}
          onChange={(e) => setForm((f) => ({ ...f, occurredOn: e.target.value }))} />
        <TimeField label={t("form.timeOptional")} name="refund-time" value={form.occurredTime} error={errors.occurredTime}
          onChange={(e) => setForm((f) => ({ ...f, occurredTime: e.target.value }))} />
        <Field label={t("form.noteOptional")} name="refund-note" placeholder={t("refund.notePlaceholder")} value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <p className="text-xs text-muted">{expense.is_card ? t("refund.noteCard") : t("refund.note")}</p>
      {msg ? <Notice tone="error">{msg}</Notice> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>{t("refund.save")}</Button>
        <Link href="/spending" className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </form>
  );
}
