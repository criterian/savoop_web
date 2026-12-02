"use client";

import {
  addInstallmentPlan, emptyInstallmentForm, entryErrorMessage, installmentFormFrom, money, parseAmount, updateInstallmentPlan,
  validateInstallment, type InstallmentForm as Form, type InstallmentRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";

export function InstallmentForm({
  budgetId, today, cards, editing,
}: { budgetId: string; today: string; cards: { id: string; name: string }[]; editing?: InstallmentRow | null }) {
  const router = useRouter();
  const initial = () => (editing ? installmentFormFrom(editing) : emptyInstallmentForm(today, cards.length === 1 ? cards[0].id : null));
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "description" | "amount" | "count" | "purchaseDate" | "purchaseTime" | "deferCycles") => ({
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
      if (editing) {
        await updateInstallmentPlan(createClient(), editing.id, r.value);
        router.push("/installments");
      } else {
        await addInstallmentPlan(createClient(), budgetId, r.value);
        setForm(initial());
        setMsg({ text: `${r.value.description} eklendi.`, tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? `${editing.description} · düzenle` : "Taksitli alışveriş ekle"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <SearchSelect
          name="inst-card" label="Kart" value={form.cardId ?? ""} placeholder="Kart seç" searchPlaceholder="Kart ara" error={errors.cardId}
          options={cards.map((c) => ({ value: c.id, label: c.name }))}
          onChange={(v) => setForm((f) => ({ ...f, cardId: v || null }))}
        />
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
        <DateField label="Alışveriş tarihi" hint="İlk taksit bu tarihin düştüğü ekstreye yazılır." {...bind("purchaseDate")} />
        <TimeField label="Saat (isteğe bağlı)" {...bind("purchaseTime")} />
        <Field label="Erteleme (isteğe bağlı, ay)" placeholder="ör. 3" inputMode="numeric" maxLength={2} {...bind("deferCycles")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editing ? <Notice>Kaydedince taksitler yeni bilgilere göre ekstrelere yeniden dağıtılır.</Notice> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/installments" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
      </div>
    </form>
  );
}
