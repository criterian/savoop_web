"use client";

import { addCard, emptyCardForm, entryErrorMessage, validateCard, type CardForm as Form } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

export function CardForm({ budgetId }: { budgetId: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(emptyCardForm);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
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
      await addCard(createClient(), budgetId, r.value);
      setForm(emptyCardForm);
      setMsg({ text: `${r.value.name} eklendi.`, tone: "info" });
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Kart ekle</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kart adı" placeholder="ör. Bonus" {...bind("name")} />
        <Field
          label="Son ödeme günü" placeholder="1–31" inputMode="numeric" maxLength={2} {...bind("dueDay")}
          hint="Hafta sonu ya da tatile denk gelirse sonraki iş gününe kayar."
        />
        <Field label="Hesap kesim günü (isteğe bağlı)" placeholder="Boşsa son ödeme − 10 gün" inputMode="numeric" maxLength={2} {...bind("statementDay")} />
        <Field label="Limit (isteğe bağlı)" placeholder="ör. 80.000" inputMode="decimal" {...bind("creditLimit")} />
        <Field label="Son 4 hane (isteğe bağlı)" placeholder="ör. 4321" inputMode="numeric" maxLength={4} {...bind("last4")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Button type="submit" busy={busy}>Kartı kaydet</Button>
      </div>
    </form>
  );
}
