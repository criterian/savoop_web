"use client";

import { effectiveMinPaymentRate, updateBudgetMinRate } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

const pct = (r: number) => String(Math.round(r * 10000) / 100).replace(".", ",");

export function MinRateForm({ budgetId, current, countryRate }: { budgetId: string; current: number | null; countryRate: number | null }) {
  const router = useRouter();
  const [text, setText] = useState(current == null ? "" : pct(current));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const parsed = text.trim() === "" ? null : Number(text.replace(",", ".")) / 100;
  const valid = parsed === null || (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1);
  const rate = effectiveMinPaymentRate(null, valid ? parsed : null, countryRate);

  async function save() {
    if (!valid) return;
    setBusy(true);
    setMsg(null);
    try {
      await updateBudgetMinRate(createClient(), budgetId, parsed);
      setMsg({ text: "Kaydedildi.", tone: "info" });
      router.refresh();
    } catch {
      setMsg({ text: "Kaydedilemedi. Tekrar dene.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Asgari ödeme oranı</h2>
      <p className="text-sm text-muted">
        {countryRate != null && `Ülke varsayılanı %${pct(countryRate)}. `}
        Bankanın oranı farklıysa buraya gir; boş bırakırsan ülke varsayılanı kullanılır. Kart bazında ayrıca değiştirilebilir.
      </p>
      <label className="flex max-w-xs items-center gap-2 rounded-xl border border-line bg-surface-alt px-3.5 focus-within:ring-2 focus-within:ring-primary">
        <span className="text-sm font-semibold text-muted">%</span>
        <input
          aria-label="Asgari ödeme oranı, yüzde"
          aria-invalid={!valid || undefined}
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={`Boş: ülke varsayılanı (%${countryRate != null ? pct(countryRate) : "40"})`}
          className="min-h-12 flex-1 bg-transparent text-base font-semibold outline-none"
        />
      </label>
      <p className={`text-xs ${valid ? "text-muted" : "text-accent-text"}`}>
        {valid ? `Uygulanan oran: %${pct(rate)}` : "0 ile 100 arasında bir değer gir."}
      </p>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Button type="button" onClick={save} busy={busy} disabled={!valid}>Kaydet</Button>
      </div>
    </section>
  );
}
