"use client";

import { addDebtPayment, amountText, entryErrorMessage, nowTime, optionalTime, parseAmount, type AccountRow, type DebtRow } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";

/** Satır içi tahsilat / ödeme (kısmi olabilir) */
export function DebtPayment({ debt, accounts, today }: { debt: DebtRow; accounts: AccountRow[]; today: string }) {
  const router = useRouter();
  const { t, locale } = useI18n();
  const lent = debt.direction === "lent";
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(amountText(debt.remaining));
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("");
  const [accountId, setAccountId] = useState(debt.account_id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" onClick={() => { setTime(nowTime()); setOpen(true); }} className="min-h-9 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:bg-primary hover:text-on-primary">
        {lent ? t("debts.collect") : t("transfer.pay")}
      </button>
    );
  }

  async function save() {
    const a = parseAmount(amount);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
    const tm = optionalTime(time);
    if (!a || !d || tm.error) return setError(t("debts.checkInput"));
    setBusy(true);
    setError(null);
    try {
      await addDebtPayment(createClient(), debt.id, a, d, accountId || null, tm.time);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(t.msg(entryErrorMessage(err)));
    } finally {
      setBusy(false);
    }
  }

  const input = "min-h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary";
  return (
    <div className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-surface-alt p-3 text-xs text-muted">
      <AmountInput aria-label={t("common.amount")} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${input} w-28`} />
      <input type="date" lang={locale} aria-label={t("form.date")} value={date} onChange={(e) => setDate(e.target.value)} className={input} />
      <input type="time" lang={locale} step={60} aria-label={t("form.timeOptional")} value={time} onChange={(e) => setTime(e.target.value.slice(0, 5))} className={input} />
      <select aria-label={lent ? t("debts.toAccount") : t("debts.fromAccount")} value={accountId} onChange={(e) => setAccountId(e.target.value)} className={input}>
        <option value="">{t("debts.noAccount")}</option>
        {accounts.filter((a) => a.currency === debt.currency).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button type="button" disabled={busy} onClick={save} className="min-h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-60">{t("common.save")}</button>
      <button type="button" onClick={() => setOpen(false)} className="font-semibold text-primary">{t("common.cancel")}</button>
      {error ? <span role="alert" className="w-full text-accent-text">{error}</span> : null}
    </div>
  );
}
