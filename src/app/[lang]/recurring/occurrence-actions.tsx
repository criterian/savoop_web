"use client";

import {
  amountText, entryErrorMessage, parseAmount, resetOccurrence, setOccurrenceAmount, skipOccurrence, type OccurrenceRow,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";

/** Tekrar satırındaki işlemler: gerçek tutar + ödendi/geldi, bu ay yok, geri al. closeHref: panelde açıldıysa kaydedince dönülecek adres */
export function OccurrenceActions({ o, closeHref }: { o: OccurrenceRow; closeHref?: string }) {
  const router = useRouter();
  const { t, f } = useI18n();
  const variable = o.kind === "variable_expense";
  const [amount, setAmount] = useState(() => amountText(o.actual_amount ?? (variable ? null : o.expected_amount)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closed = o.phase === "done" || o.phase === "skipped";

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (closeHref) router.replace(closeHref, { scroll: false });
      router.refresh();
    } catch (e) {
      setError(t.msg(entryErrorMessage(e)));
    } finally {
      setBusy(false);
    }
  }

  const btn = "min-h-9 rounded-lg px-3 text-sm font-semibold disabled:opacity-60";
  const saveLabel = o.on_card ? t("recurring.occ.saveAmount") : o.kind === "income" ? t("recurring.occ.received") : t("recurring.occ.paid");
  return (
    <div className="flex flex-col items-end gap-1">
      {o.original_amount != null ? (
        <span id={`fx-${o.id}`} className="max-w-72 text-end text-xs text-muted">
          {t("recurring.occ.fxHint", { amount: f.money(o.original_amount, o.currency) })}
        </span>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <AmountInput
          aria-label={t("recurring.occ.amountAria", { name: o.name })} aria-describedby={o.original_amount != null ? `fx-${o.id}` : undefined} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
          placeholder={o.expected_amount != null ? `~${f.money(o.expected_amount)}` : t("common.amount")}
          className="min-h-9 w-28 rounded-lg border border-line bg-surface px-2 text-end text-sm tabular-nums outline-none focus:ring-2 focus:ring-primary"
        />
        <button type="button" disabled={busy} className={`${btn} bg-primary-soft text-primary-strong hover:bg-primary hover:text-on-primary`}
          onClick={() => {
            const v = parseAmount(amount);
            if (v == null) return setError(t("validation.amount"));
            run(() => setOccurrenceAmount(createClient(), o.id, v, true));
          }}>
          {saveLabel}
        </button>
        {closed ? (
          <button type="button" disabled={busy} className={`${btn} text-muted hover:underline`} onClick={() => run(() => resetOccurrence(createClient(), o.id))}>
            {t("common.undo")}
          </button>
        ) : (
          <button type="button" disabled={busy} className={`${btn} text-muted hover:underline`} onClick={() => run(() => skipOccurrence(createClient(), o.id))}>
            {t("occurrence.phase.skipped")}
          </button>
        )}
      </div>
      {error ? <p role="alert" className="text-xs text-accent-text">{error}</p> : null}
    </div>
  );
}
