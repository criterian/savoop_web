"use client";

import {
  addInstallmentPlan, emptyInstallmentForm, entryErrorMessage, money, parseAmount, validateInstallment,
  type InstallmentForm as Form,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

export function InstallmentForm({ budgetId, today, cards }: { budgetId: string; today: string; cards: { id: string; name: string }[] }) {
  const router = useRouter();
  const initial = () => emptyInstallmentForm(today, cards.length === 1 ? cards[0].id : null);
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "description" | "amount" | "count" | "purchaseDate" | "deferCycles") => ({
    name: `inst-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });

  const amt = parseAmount(form.amount);
  const n = Number(form.count);
  const preview = amt && n >= 1 && n <= 60 ? (form.amountMode === "total" ? `${n} × ${money(amt / n)}` : `Toplam ${money(amt * n)}`) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateInstallment(form);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      await addInstallmentPlan(createClient(), budgetId, r.value);
      setForm(initial());
      setMsg({ text: `${r.value.description} eklendi.`, tone: "info" });
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Taksitli alışveriş ekle</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Kart</span>
          <select
            name="inst-card" value={form.cardId ?? ""} aria-invalid={errors.cardId ? true : undefined}
            onChange={(e) => setForm((f) => ({ ...f, cardId: e.target.value || null }))}
            className={`min-h-12 rounded-xl border bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary ${errors.cardId ? "border-accent" : "border-line"}`}
          >
            <option value="">Kart seç</option>
            {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {errors.cardId ? <span className="text-xs text-accent-text">{errors.cardId}</span> : null}
        </label>
        <Field label="Ne aldın?" placeholder="ör. Buzdolabı" {...bind("description")} />
        <fieldset className="flex flex-col gap-1.5 sm:col-span-2">
          <legend className="mb-1.5 text-sm font-semibold">Tutarı nasıl gireceksin?</legend>
          <div className="flex flex-wrap gap-2">
            {([["total", "Toplam tutar"], ["monthly", "Aylık taksit"]] as const).map(([v, l]) => (
              <label key={v} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.amountMode === v ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
                <input type="radio" name="inst-mode" value={v} checked={form.amountMode === v} className="sr-only" onChange={() => setForm((f) => ({ ...f, amountMode: v }))} />
                {l}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={form.amountMode === "total" ? "Toplam tutar (₺)" : "Aylık taksit (₺)"} placeholder="ör. 22.050" inputMode="decimal" {...bind("amount")} />
        <Field label="Taksit sayısı" placeholder="ör. 9" inputMode="numeric" maxLength={2} hint={preview ?? undefined} {...bind("count")} />
        <Field label="Alışveriş tarihi" placeholder="GG.AA.YYYY" inputMode="numeric" maxLength={10} hint="İlk taksit bu tarihin düştüğü ekstreye yazılır." {...bind("purchaseDate")} />
        <Field label="Erteleme (isteğe bağlı, ay)" placeholder="ör. 3" inputMode="numeric" maxLength={2} {...bind("deferCycles")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Button type="submit" busy={busy}>Kaydet</Button>
      </div>
    </form>
  );
}
