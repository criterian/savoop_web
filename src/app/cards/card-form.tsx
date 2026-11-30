"use client";

import { addCard, cardFormFrom, emptyCardForm, entryErrorMessage, updateCard, validateCard, type CardForm as Form, type CardSummary } from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

export function CardForm({ budgetId, editing }: { budgetId: string; editing?: CardSummary | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? cardFormFrom(editing) : emptyCardForm));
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
      if (editing) {
        await updateCard(createClient(), editing.id, r.value);
        router.push("/cards");
      } else {
        await addCard(createClient(), budgetId, r.value);
        setForm(emptyCardForm);
        setMsg({ text: `${r.value.name} eklendi.`, tone: "info" });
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
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : "Kart ekle"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kart adı" placeholder="ör. Bonus" {...bind("name")} />
        <Field
          label="Son ödeme günü" placeholder="1–31" inputMode="numeric" maxLength={2} {...bind("dueDay")}
          hint="Hafta sonu ya da tatile denk gelirse sonraki iş gününe kayar."
        />
        <Field label="Hesap kesim günü (isteğe bağlı)" placeholder="Boşsa son ödeme − 10 gün" inputMode="numeric" maxLength={2} {...bind("statementDay")} />
        <Field label="Limit (isteğe bağlı)" placeholder="ör. 80.000" inputMode="decimal" {...bind("creditLimit")} />
        <Field label="Son 4 hane (isteğe bağlı)" placeholder="ör. 4321" inputMode="numeric" maxLength={4} {...bind("last4")} />
        <Field label="Bu kartın asgari ödeme oranı (isteğe bağlı, %)" placeholder="Boş: Ayarlar'daki oran" inputMode="decimal" maxLength={5} {...bind("minRate")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editing ? <Notice>Son ödeme ya da kesim günü değişirse harcamalar, taksitler ve karttaki faturalar ekstrelere yeniden dağıtılır.</Notice> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>{editing ? "Kaydet" : "Kartı kaydet"}</Button>
        {editing ? <Link href="/cards" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
      </div>
    </form>
  );
}
