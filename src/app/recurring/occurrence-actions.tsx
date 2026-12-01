"use client";

import {
  entryErrorMessage, money, parseAmount, resetOccurrence, setOccurrenceAmount, skipOccurrence, type OccurrenceRow,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

const toText = (n: number | null) => (n == null ? "" : String(n).replace(".", ","));

/** Tekrar satırındaki işlemler: gerçek tutar + ödendi/geldi, bu ay yok, geri al */
export function OccurrenceActions({ o }: { o: OccurrenceRow }) {
  const router = useRouter();
  const variable = o.kind === "variable_expense";
  const [amount, setAmount] = useState(() => toText(o.actual_amount ?? (variable ? null : o.expected_amount)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closed = o.phase === "done" || o.phase === "skipped";

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError(entryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const btn = "min-h-9 rounded-lg px-3 text-sm font-semibold disabled:opacity-60";
  const saveLabel = o.on_card ? "Tutarı kaydet" : o.kind === "income" ? "Geldi" : "Ödendi";
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <input
          aria-label={`${o.name} tutarı`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
          placeholder={o.expected_amount != null ? `~${money(o.expected_amount)}` : "Tutar"}
          className="min-h-9 w-28 rounded-lg border border-line bg-surface px-2 text-right text-sm tabular-nums outline-none focus:ring-2 focus:ring-primary"
        />
        <button type="button" disabled={busy} className={`${btn} bg-primary-soft text-primary-strong hover:bg-primary hover:text-on-primary`}
          onClick={() => {
            const v = parseAmount(amount);
            if (v == null) return setError("Tutarı rakamla yaz.");
            run(() => setOccurrenceAmount(createClient(), o.id, v, true));
          }}>
          {saveLabel}
        </button>
        {closed ? (
          <button type="button" disabled={busy} className={`${btn} text-muted hover:underline`} onClick={() => run(() => resetOccurrence(createClient(), o.id))}>
            Geri al
          </button>
        ) : (
          <button type="button" disabled={busy} className={`${btn} text-muted hover:underline`} onClick={() => run(() => skipOccurrence(createClient(), o.id))}>
            Bu ay yok
          </button>
        )}
      </div>
      {error ? <p role="alert" className="text-xs text-accent-text">{error}</p> : null}
    </div>
  );
}
