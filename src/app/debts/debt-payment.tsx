"use client";

import { addDebtPayment, entryErrorMessage, formatDateTR, parseAmount, parseDateTR, type AccountRow, type DebtRow } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

/** Satır içi tahsilat / ödeme (kısmi olabilir) */
export function DebtPayment({ debt, accounts, today }: { debt: DebtRow; accounts: AccountRow[]; today: string }) {
  const router = useRouter();
  const lent = debt.direction === "lent";
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(debt.remaining).replace(".", ","));
  const [date, setDate] = useState(formatDateTR(today));
  const [accountId, setAccountId] = useState(debt.account_id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-9 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:bg-primary hover:text-on-primary">
        {lent ? "Tahsil et" : "Öde"}
      </button>
    );
  }

  async function save() {
    const a = parseAmount(amount);
    const d = parseDateTR(date);
    if (!a || !d) return setError("Tutarı ve tarihi kontrol et.");
    setBusy(true);
    setError(null);
    try {
      await addDebtPayment(createClient(), debt.id, a, d, accountId || null);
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
    <div className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-surface-alt p-3 text-xs text-muted">
      <input aria-label="Tutar" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={`${input} w-28`} />
      <input aria-label="Tarih" inputMode="numeric" maxLength={10} value={date} onChange={(e) => setDate(e.target.value)} className={`${input} w-28`} />
      <select aria-label={lent ? "Hangi hesaba girdi" : "Hangi hesaptan çıktı"} value={accountId} onChange={(e) => setAccountId(e.target.value)} className={input}>
        <option value="">Hesaba yansımasın</option>
        {accounts.filter((a) => a.currency === debt.currency).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button type="button" disabled={busy} onClick={save} className="min-h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-60">Kaydet</button>
      <button type="button" onClick={() => setOpen(false)} className="font-semibold text-primary">Vazgeç</button>
      {error ? <span role="alert" className="w-full text-accent-text">{error}</span> : null}
    </div>
  );
}
