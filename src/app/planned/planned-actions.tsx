"use client";

import { completePlanned, entryErrorMessage, formatDateTR, optionalTime, parseAmount, parseDateTR, reopenPlanned, type PlannedRow } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

/** Gerçekleşti (gerçek tutar ve tarihle işlem oluşturur) ya da geri al */
export function PlannedActions({ item, today }: { item: PlannedRow; today: string }) {
  const router = useRouter();
  const income = item.kind === "income";
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(item.amount).replace(".", ","));
  const [date, setDate] = useState(formatDateTR(item.due_date < today ? item.due_date : today));
  const [time, setTime] = useState(item.due_time?.slice(0, 5) ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(entryErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (item.transaction_id) {
    return (
      <button type="button" disabled={busy} onClick={() => run(() => reopenPlanned(createClient(), item.id))}
        className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary underline-offset-2 hover:underline">
        Geri al
      </button>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-9 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:bg-primary hover:text-on-primary">
        {income ? "Geldi" : "Ödendi"}
      </button>
    );
  }

  const input = "min-h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary";
  return (
    <div className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-surface-alt p-3 text-xs text-muted">
      <span>Gerçek tutar, tarih ve saat:</span>
      <input aria-label="Tutar" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${input} w-28`} />
      <input aria-label="Tarih" type="date" value={parseDateTR(date) ?? ""} onChange={(e) => setDate(e.target.value ? formatDateTR(e.target.value) : "")} className={`${input} w-36`} />
      <input aria-label="Saat (isteğe bağlı)" type="time" step={60} value={time} onChange={(e) => setTime(e.target.value.slice(0, 5))} className={`${input} w-28`} />
      <button type="button" disabled={busy}
        onClick={() => {
          const a = parseAmount(amount);
          const d = parseDateTR(date);
          const t = optionalTime(time);
          if (!a || !d || t.error) return setError("Tutarı, tarihi ve saati kontrol et.");
          run(() => completePlanned(createClient(), item.id, a, d, null, t.time));
        }}
        className="min-h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-60">
        Kaydet
      </button>
      <button type="button" onClick={() => setOpen(false)} className="font-semibold text-primary">Vazgeç</button>
      <span className="w-full">{income ? "Gelir olarak" : "Harcama olarak"} seçili hesaba işlenir.</span>
      {error ? <span role="alert" className="w-full text-accent-text">{error}</span> : null}
    </div>
  );
}
