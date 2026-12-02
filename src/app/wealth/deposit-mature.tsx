"use client";

import { entryErrorMessage, formatDateTR, matureDeposit, parseAmount, parseDateTR, parsePercent, type AccountRow, type DepositRow } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

/** Vade sonu: faizi işle, yenile ya da vadesize aktarıp kapat */
export function DepositMature({ deposit, accounts, today }: { deposit: DepositRow; accounts: AccountRow[]; today: string }) {
  const router = useRouter();
  const term = Math.round((Date.parse(deposit.deposit_end) - Date.parse(deposit.deposit_start)) / 86_400_000);
  const [open, setOpen] = useState(false);
  const [interest, setInterest] = useState(String(deposit.expected_interest).replace(".", ","));
  const [mode, setMode] = useState<"renew" | "close">("renew");
  const [until, setUntil] = useState(formatDateTR(addDays(deposit.deposit_end, term)));
  const [rate, setRate] = useState(String(Math.round(deposit.deposit_rate * 10000) / 100).replace(".", ","));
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
        Vade sonu
      </button>
    );
  }

  async function save() {
    const i = interest.trim() ? parseAmount(interest) : 0;
    if (i == null) return setError("Faiz tutarını kontrol et.");
    const on = deposit.deposit_end < today ? deposit.deposit_end : today;
    let renewUntil: string | null = null;
    let newRate: number | null = null;
    if (mode === "renew") {
      renewUntil = parseDateTR(until);
      newRate = parsePercent(rate);
      if (!renewUntil || newRate == null || Number.isNaN(newRate)) return setError("Yeni vade tarihini ve faizi kontrol et.");
    } else if (!to) return setError("Aktarılacak hesabı seç.");
    setBusy(true);
    setError(null);
    try {
      await matureDeposit(createClient(), deposit.id, { interest: i, on, renewUntil, newRate, toAccountId: mode === "close" ? to : null });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(entryErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const input = "min-h-9 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary";
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl bg-surface-alt p-3 text-xs text-muted">
      <label className="flex flex-wrap items-center gap-2">
        Hesaba geçen net faiz ({deposit.currency === "TRY" ? "₺" : deposit.currency})
        <input inputMode="decimal" value={interest} onChange={(e) => setInterest(e.target.value)} className={`${input} w-28`} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "renew"} onChange={() => setMode("renew")} /> Yenile</label>
        <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "close"} onChange={() => setMode("close")} /> Kapat ve aktar</label>
      </div>
      {mode === "renew" ? (
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Yeni vade tarihi" inputMode="numeric" maxLength={10} value={until} onChange={(e) => setUntil(e.target.value)} className={`${input} w-28`} />
          <input aria-label="Yeni yıllık faiz" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={`${input} w-20`} />
          <span>% yıllık</span>
        </div>
      ) : (
        <select aria-label="Aktarılacak hesap" value={to} onChange={(e) => setTo(e.target.value)} className={input}>
          {targets.length ? targets.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)
            : <option value="">Önce {deposit.currency} bir vadesiz hesap ekle</option>}
        </select>
      )}
      <div className="flex items-center gap-3">
        <button type="button" disabled={busy} onClick={save} className="min-h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-60">Kaydet</button>
        <button type="button" onClick={() => setOpen(false)} className="font-semibold text-primary">Vazgeç</button>
      </div>
      {error ? <span role="alert" className="text-accent-text">{error}</span> : null}
    </div>
  );
}
