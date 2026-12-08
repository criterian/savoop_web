"use client";

import {
  accountChoices, entryErrorMessage, parseAmount, paymentOptions, payStatement, undoStatementPayment,
  type AccountRow, type StatementRow,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";

/** Ekstre satırındaki işlemler: tamamını / asgariyi / başka tutarı öde, ödemeyi geri al */
export function StatementActions({ s, today, accounts }: { s: StatementRow; today: string; accounts: AccountRow[] }) {
  const router = useRouter();
  const { t, f, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromId, setFromId] = useState<string>("");

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setOpen(false);
      setAmount("");
      router.refresh();
    } catch (e) {
      setError(t.msg(entryErrorMessage(e)));
    } finally {
      setBusy(false);
    }
  }

  const pay = (value: number | null) => {
    const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
    if (!paidOn) return setError(t("validation.date"));
    run(() => payStatement(createClient(), s.id, value, paidOn, fromId || null));
  };

  if (s.phase === "paid") {
    return (
      <button type="button" disabled={busy} className="min-h-9 text-xs font-semibold text-muted underline-offset-2 hover:underline disabled:opacity-60"
        onClick={() => window.confirm(t("cards.undoConfirm", { card: s.card_name, amount: f.money(s.paid) })) && run(() => undoStatementPayment(createClient(), s.id))}>
        {busy ? t("cards.undoing") : t("cards.undoPayment")}
      </button>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="min-h-9 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:bg-primary hover:text-on-primary">
        {t("cards.markPaid")}
      </button>
    );
  }

  const chip = "min-h-9 rounded-full border border-line px-3 text-sm font-semibold hover:border-primary disabled:opacity-60";
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl bg-surface-alt p-3">
      <div className="flex flex-wrap items-center gap-2">
        {paymentOptions(s).map((o) => (
          <button key={o.key} type="button" disabled={busy} className={chip} onClick={() => pay(o.key === "full" ? null : o.amount)}>
            {t(o.labelKey)} · {f.money(o.amount)}
          </button>
        ))}
        <span className="flex items-center gap-1">
          <AmountInput aria-label={t("cards.otherAmount")} inputMode="decimal" placeholder={t("cards.otherAmount")} value={amount} onChange={(e) => setAmount(e.target.value)}
            className="min-h-9 w-32 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary" />
          <button type="button" disabled={busy} className={chip}
            onClick={() => {
              const v = parseAmount(amount);
              if (v == null || v <= 0) return setError(t("cards.paidAmountInvalid"));
              pay(v);
            }}>
            {t("common.save")}
          </button>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <label className="flex items-center gap-1">
          {t("cards.paymentDate")}
          <input type="date" lang={locale} aria-label={t("cards.paymentDate")} value={date} onChange={(e) => setDate(e.target.value)}
            className="min-h-8 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary" />
        </label>
        <label className="flex items-center gap-1">
          {t("cards.accountLower")}
          <select aria-label={t("cards.paidFrom")} value={fromId} onChange={(e) => setFromId(e.target.value)}
            className="min-h-8 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary">
            {accountChoices(accounts, [], { cards: false, baseOnly: true, fallbackLabel: t("accounts.bankOrCash") }).map((o) => <option key={o.value ?? "default"} value={o.value ?? ""}>{o.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => setOpen(false)} className="ms-auto font-semibold text-primary">{t("common.cancel")}</button>
      </div>
      {error ? <p role="alert" className="text-xs text-accent-text">{error}</p> : null}
    </div>
  );
}
