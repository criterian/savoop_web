"use client";

import {
  accountChoices, amountText, entryErrorMessage, nowTime, optionalTime, parseAmount, paymentOptions, payStatement, undoStatementPayment,
  type AccountRow, type StatementRow,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";
import { PaymentOptions } from "@/components/payment-options";

/** Ekstre satırındaki işlemler: ekstre borcunu / asgariyi seçerek ya da tutar yazarak öde, ödemeyi geri al */
export function StatementActions({ s, today, accounts }: { s: StatementRow; today: string; accounts: AccountRow[] }) {
  const router = useRouter();
  const { t, f, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromId, setFromId] = useState<string>("");

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(t.msg(entryErrorMessage(e)));
    } finally {
      setBusy(false);
    }
  }

  const options = paymentOptions(s);
  const value = parseAmount(amount);
  const pay = () => {
    if (value == null || value <= 0) return setError(t("cards.paidAmountInvalid"));
    const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
    if (!paidOn) return setError(t("validation.date"));
    const tm = optionalTime(time);
    if (tm.error) return setError(t.msg(tm.error));
    run(() => payStatement(createClient(), s.id, value, paidOn, fromId || null, tm.time));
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
      <button type="button" onClick={() => { setAmount(amountText(options[0].amount)); setTime(nowTime()); setOpen(true); }}
        className="min-h-9 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:bg-primary hover:text-on-primary">
        {t("cards.markPaid")}
      </button>
    );
  }

  return (
    <div className="flex w-full flex-col gap-3 rounded-xl bg-surface-alt p-3">
      <PaymentOptions options={options} value={value} onPick={setAmount} />
      <div className="flex flex-wrap items-center gap-2">
        <AmountInput aria-label={t("common.amount")} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
          className="min-h-9 w-36 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary" />
        <button type="button" disabled={busy} onClick={pay} className="min-h-9 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-60">{t("transfer.pay")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <label className="flex items-center gap-1">
          {t("cards.paymentDate")}
          <input type="date" lang={locale} aria-label={t("cards.paymentDate")} value={date} onChange={(e) => setDate(e.target.value)}
            className="min-h-8 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary" />
          <input type="time" lang={locale} step={60} aria-label={t("form.timeOptional")} value={time} onChange={(e) => setTime(e.target.value.slice(0, 5))}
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
