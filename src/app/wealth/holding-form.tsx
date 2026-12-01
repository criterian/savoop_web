"use client";

import {
  applyRate, deleteHolding, emptyHoldingForm, entryErrorMessage, holdingFormFrom, holdingKindLabel, holdingKinds, saveHolding,
  validateHolding, type HoldingForm as Form, type HoldingKind, type HoldingRow, type MarketRate,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { Pills } from "@/components/pills";
import { shortDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

export function HoldingForm({ budgetId, editing, rates }: { budgetId: string; editing?: HoldingRow | null; rates: MarketRate[] }) {
  const router = useRouter();
  const byCode = (code: string | null) => rates.find((r) => r.code === code) ?? null;
  const fresh = (kind: HoldingKind) => {
    const f = emptyHoldingForm(kind);
    return applyRate(f, byCode(f.priceCode));
  };
  const [form, setForm] = useState<Form>(() => (editing ? holdingFormFrom(editing) : fresh("fx")));
  const kindRates = rates.filter((r) => r.kind === form.kind);
  const rate = byCode(form.priceCode);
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
        setForm(fresh(form.kind));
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
        onChange={(kind) => setForm((f) => (editing ? { ...f, kind } : fresh(kind)))} />
      {kindRates.length ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Fiyat</span>
          <select name="hold-rate" value={form.priceCode ?? ""} onChange={(e) => setForm((f) => applyRate(f, byCode(e.target.value || null)))}
            className="min-h-12 rounded-xl border border-line bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary">
            {kindRates.map((r) => <option key={r.code} value={r.code}>{r.name} · otomatik ({r.price.toLocaleString("tr-TR")} ₺)</option>)}
            <option value="">Fiyatı elle gireceğim</option>
          </select>
          <span className="text-xs text-muted">
            {rate
              ? `${rate.source === "TCMB" ? "TCMB döviz alış kuru" : rate.source === "Piyasa" ? "Piyasa alış fiyatı" : rate.source} · ${shortDate(rate.rate_date)}. Saatte bir güncellenir.`
              : "Fiyat otomatik güncellenmez; değiştikçe kendin girersin."}
          </span>
        </label>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad" placeholder="ör. Dolar, Çeyrek altın, THYAO" {...bind("name")} />
        <Field label="Birim" placeholder="ör. USD, gram, adet" {...bind("unit")} />
        <Field label="Miktar" placeholder="ör. 100" inputMode="decimal" {...bind("quantity")} />
        {rate ? null : <Field label="1 birimin fiyatı (₺)" placeholder="ör. 42,35" inputMode="decimal" hint="Bugünkü kur ya da satış fiyatı." {...bind("unitPrice")} />}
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
