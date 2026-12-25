"use client";

import { amountText, completePlanned, entryErrorMessage, formatDateTR, nowTime, optionalTime, parseAmount, parseDateTR, reopenPlanned, type PlannedRow } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";

/** Gerçekleşti (gerçek tutar ve tarihle işlem oluşturur) ya da geri al */
export function PlannedActions({ item, today }: { item: PlannedRow; today: string }) {
  const router = useRouter();
  const { t, locale } = useI18n();
  const income = item.kind === "income";
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(amountText(item.amount));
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
      setError(t.msg(entryErrorMessage(err)));
    } finally {
      setBusy(false);
    }
  }

  if (item.transaction_id) {
    return (
      <button type="button" disabled={busy} onClick={() => run(() => reopenPlanned(createClient(), item.id))}
        className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary underline-offset-2 hover:underline">
        {t("common.undo")}
      </button>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => { setTime((x) => x || nowTime()); setOpen(true); }} className="min-h-9 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:bg-primary hover:text-on-primary">
        {income ? t("recurring.occ.received") : t("recurring.occ.paid")}
      </button>
    );
  }

  const input = "min-h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary";
  return (
    <div className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-surface-alt p-3 text-xs text-muted">
      <span>{t("planned.actualPrompt")}</span>
      <AmountInput aria-label={t("common.amount")} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${input} w-28`} />
      <input aria-label={t("form.date")} type="date" lang={locale} value={parseDateTR(date) ?? ""} onChange={(e) => setDate(e.target.value ? formatDateTR(e.target.value) : "")} className={`${input} w-36`} />
      <input aria-label={t("form.timeOptional")} type="time" lang={locale} step={60} value={time} onChange={(e) => setTime(e.target.value.slice(0, 5))} className={`${input} w-28`} />
      <button type="button" disabled={busy}
        onClick={() => {
          const a = parseAmount(amount);
          const d = parseDateTR(date);
          const tm = optionalTime(time);
          if (!a || !d || tm.error) return setError(t("planned.checkInput"));
          run(() => completePlanned(createClient(), item.id, a, d, null, tm.time));
        }}
        className="min-h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-60">
        {t("common.save")}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="font-semibold text-primary">{t("common.cancel")}</button>
      <span className="w-full">{income ? t("planned.recordAsIncome") : t("planned.recordAsExpense")}</span>
      {error ? <span role="alert" className="w-full text-accent-text">{error}</span> : null}
    </div>
  );
}
