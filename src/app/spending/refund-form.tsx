"use client";

import {
  emptyRefundForm, entryErrorMessage, refundTransaction, validateRefund, type RefundForm as Form, type TransactionRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice } from "@/components/form";
import { money, shortDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

/** Harcamanın üzerinden iade: tamamı ya da bir kısmı, harcamanın hesabına / kartına geri yazılır */
export function RefundForm({ expense, today }: { expense: TransactionRow; today: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => emptyRefundForm(today));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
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
      setMsg(entryErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form id="iade" onSubmit={submit} noValidate className="flex scroll-mt-24 flex-col gap-4 rounded-2xl border border-primary bg-surface p-5">
      <h2 className="text-sm font-semibold">İade al</h2>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-background p-4">
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold">{expense.description ?? expense.category ?? "Harcama"}</span>
          <span className="text-xs text-muted">
            {shortDate(expense.occurred_on)} · {expense.account}{expense.category && expense.description ? ` · ${expense.category}` : ""}
          </span>
        </span>
        <span className="flex flex-col items-end text-sm tabular-nums">
          <span className="font-semibold">{money(expense.original_amount, cur)}</span>
          {expense.refunded ? <span className="text-xs text-primary">+{money(expense.refunded, cur)} iade edildi</span> : null}
        </span>
      </div>
      <div role="radiogroup" aria-label="Ne kadarı iade edildi?" className="flex flex-wrap gap-2">
        {([["full", expense.refunded ? "Kalanın tamamı" : "Tamamı"], ["partial", "Bir kısmı"]] as const).map(([v, l]) => (
          <label key={v} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.mode === v ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
            <input type="radio" name="refund-mode" value={v} checked={form.mode === v} className="sr-only" onChange={() => setForm((f) => ({ ...f, mode: v }))} />
            {l}
          </label>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {form.mode === "partial" ? (
          <Field label={`İade tutarı (en çok ${money(left, cur)})`} name="refund-amount" placeholder="ör. 600" inputMode="decimal" autoFocus
            value={form.amount} error={errors.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
        ) : (
          <p className="self-end rounded-xl bg-primary-soft p-3 text-sm text-primary-strong">{money(left, cur)} {expense.account} hesabına geri yazılır.</p>
        )}
        <DateField label="İade tarihi" name="refund-date" value={form.occurredOn} error={errors.occurredOn}
          onChange={(e) => setForm((f) => ({ ...f, occurredOn: e.target.value }))} />
        <Field label="Not (isteğe bağlı)" name="refund-note" placeholder="ör. Beden değişimi" value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      <p className="text-xs text-muted">İade, harcamanın kategorisinden düşer{expense.is_card ? " ve kartın ekstresini azaltır" : ""}. Gelir olarak sayılmaz.</p>
      {msg ? <Notice tone="error">{msg}</Notice> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>İadeyi kaydet</Button>
        <Link href="/spending" className="text-sm font-semibold text-primary">Vazgeç</Link>
      </div>
    </form>
  );
}
