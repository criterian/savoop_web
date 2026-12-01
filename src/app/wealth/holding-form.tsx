"use client";

import {
  deleteHolding, emptyHoldingForm, entryErrorMessage, holdingDefaults, holdingFormFrom, holdingKindLabel, holdingKinds, saveHolding,
  validateHolding, type HoldingForm as Form, type HoldingKind, type HoldingRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { Pills } from "@/components/pills";
import { createClient } from "@/lib/supabase/client";

export function HoldingForm({ budgetId, editing }: { budgetId: string; editing?: HoldingRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? holdingFormFrom(editing) : emptyHoldingForm()));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "name" | "unit" | "quantity" | "unitPrice" | "costTotal" | "note") => ({
    name: `hold-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/wealth");
      else {
        setForm(emptyHoldingForm(form.kind));
        setMsg({ text: done, tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateHolding(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => saveHolding(createClient(), budgetId, r.value, editing?.id), `${r.value.name} eklendi.`);
  }

  return (
    <form id="varlik" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : "Döviz, altın ya da yatırım ekle"}</h2>
      <Pills<HoldingKind> legend="Tür" name="hold-kind" value={form.kind}
        options={holdingKinds.map((k) => ({ value: k, label: holdingKindLabel[k] }))}
        onChange={(kind) => setForm((f) => ({ ...f, kind, ...(editing ? {} : holdingDefaults[kind]) }))} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad" placeholder="ör. Dolar, Çeyrek altın, THYAO" {...bind("name")} />
        <Field label="Birim" placeholder="ör. USD, gram, adet" {...bind("unit")} />
        <Field label="Miktar" placeholder="ör. 100" inputMode="decimal" {...bind("quantity")} />
        <Field label="1 birimin fiyatı (₺)" placeholder="ör. 42,35" inputMode="decimal" hint="Bugünkü kur ya da satış fiyatı." {...bind("unitPrice")} />
        <Field label="Toplam maliyet (₺, isteğe bağlı)" placeholder="Kâr / zarar için" inputMode="decimal" {...bind("costTotal")} />
        <Field label="Not (isteğe bağlı)" placeholder="ör. Kasada, banka hesabında" {...bind("note")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/wealth" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
        {editing ? (
          <button type="button" disabled={busy} className="ml-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(`${editing.name} silinsin mi?`) && run(() => deleteHolding(createClient(), editing.id), "")}>
            Sil
          </button>
        ) : null}
      </div>
    </form>
  );
}
