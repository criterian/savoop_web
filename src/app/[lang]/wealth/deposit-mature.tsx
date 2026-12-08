"use client";

import { entryErrorMessage, inputNumber, matureDeposit, parseAmount, parsePercent, type AccountRow, type DepositRow } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";

const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

/** Vade sonu: faizi işle, yenile ya da vadesize aktarıp kapat */
export function DepositMature({ deposit, accounts, today }: { deposit: DepositRow; accounts: AccountRow[]; today: string }) {
  const router = useRouter();
  const { t, f, locale } = useI18n();
  const term = Math.round((Date.parse(deposit.deposit_end) - Date.parse(deposit.deposit_start)) / 86_400_000);
  const [open, setOpen] = useState(false);
  const [interest, setInterest] = useState(inputNumber(deposit.expected_interest));
  const [mode, setMode] = useState<"renew" | "close">("renew");
  const [until, setUntil] = useState(addDays(deposit.deposit_end, term));
  const [rate, setRate] = useState(inputNumber(Math.round(deposit.deposit_rate * 10000) / 100));
  // Vadeli kapanınca para aynı para birimindeki bir hesaba aktarılır
  const targets = accounts.filter((a) => a.currency === deposit.currency);
  const [to, setTo] = useState(targets.find((a) => a.is_default)?.id ?? targets[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const due = deposit.deposit_end <= today;

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${due ? "bg-primary text-on-primary" : "bg-primary-soft text-primary-strong hover:bg-primary hover:text-on-primary"}`}>
        {t("wealth.mature.open")}
      </button>
    );
  }

  async function save() {
    const i = interest.trim() ? parseAmount(interest) : 0;
    if (i == null) return setError(t("wealth.mature.checkInterest"));
    const on = deposit.deposit_end < today ? deposit.deposit_end : today;
    let renewUntil: string | null = null;
    let newRate: number | null = null;
    if (mode === "renew") {
      renewUntil = /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null;
      newRate = parsePercent(rate);
      if (!renewUntil || newRate == null || Number.isNaN(newRate)) return setError(t("wealth.mature.checkRenew"));
    } else if (!to) return setError(t("wealth.mature.pickAccount"));
    setBusy(true);
    setError(null);
    try {
      await matureDeposit(createClient(), deposit.id, { interest: i, on, renewUntil, newRate, toAccountId: mode === "close" ? to : null });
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
    <div className="flex w-full flex-col gap-2 rounded-xl bg-surface-alt p-3 text-xs text-muted">
      <label className="flex flex-wrap items-center gap-2">
        {t("wealth.mature.interest", { unit: f.currencySymbol(deposit.currency) })}
        <AmountInput inputMode="decimal" value={interest} onChange={(e) => setInterest(e.target.value)} className={`${input} w-28`} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "renew"} onChange={() => setMode("renew")} /> {t("wealth.mature.renew")}</label>
        <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "close"} onChange={() => setMode("close")} /> {t("wealth.mature.close")}</label>
      </div>
      {mode === "renew" ? (
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label={t("wealth.mature.newDate")} type="date" lang={locale} value={until} onChange={(e) => setUntil(e.target.value)} className={`${input} w-40`} />
          <AmountInput aria-label={t("wealth.mature.newRate")} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={`${input} w-20`} />
          <span>{t("wealth.mature.perYear")}</span>
        </div>
      ) : (
        <select aria-label={t("wealth.mature.target")} value={to} onChange={(e) => setTo(e.target.value)} className={input}>
          {targets.length ? targets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)
            : <option value="">{t("wealth.mature.addAccountFirst", { currency: deposit.currency })}</option>}
        </select>
      )}
      <div className="flex items-center gap-3">
        <button type="button" disabled={busy} onClick={save} className="min-h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-60">{t("common.save")}</button>
        <button type="button" onClick={() => setOpen(false)} className="font-semibold text-primary">{t("common.cancel")}</button>
      </div>
      {error ? <span role="alert" className="text-accent-text">{error}</span> : null}
    </div>
  );
}
