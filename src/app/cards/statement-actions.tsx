"use client";

import {
  accountChoices, entryErrorMessage, formatDateTR, money, parseAmount, parseDateTR, paymentOptions, payStatement, undoStatementPayment,
  type AccountRow, type StatementRow,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

/** Ekstre satırındaki işlemler: tamamını / asgariyi / başka tutarı öde, ödemeyi geri al */
export function StatementActions({ s, today, accounts }: { s: StatementRow; today: string; accounts: AccountRow[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(formatDateTR(today));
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
      setError(entryErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const pay = (value: number | null) => {
    const paidOn = parseDateTR(date);
    if (!paidOn) return setError("Tarihi GG.AA.YYYY biçiminde yaz.");
    run(() => payStatement(createClient(), s.id, value, paidOn, fromId || null));
  };

  if (s.phase === "paid") {
    return (
      <button type="button" disabled={busy} className="min-h-9 text-xs font-semibold text-muted underline-offset-2 hover:underline disabled:opacity-60"
        onClick={() => window.confirm(`${s.card_name} ekstresinin ${money(s.paid)} ödeme kaydı silinsin mi?`) && run(() => undoStatementPayment(createClient(), s.id))}>
        {busy ? "Geri alınıyor…" : "Ödemeyi geri al"}
      </button>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}
        className="min-h-9 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:bg-primary hover:text-on-primary">
        Ödendi işaretle
      </button>
    );
  }

  const chip = "min-h-9 rounded-full border border-line px-3 text-sm font-semibold hover:border-primary disabled:opacity-60";
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl bg-surface-alt p-3">
      <div className="flex flex-wrap items-center gap-2">
        {paymentOptions(s).map((o) => (
          <button key={o.key} type="button" disabled={busy} className={chip} onClick={() => pay(o.key === "full" ? null : o.amount)}>
            {o.label} · {money(o.amount)}
          </button>
        ))}
        <span className="flex items-center gap-1">
          <input aria-label="Başka tutar" inputMode="decimal" placeholder="Başka tutar" value={amount} onChange={(e) => setAmount(e.target.value)}
            className="min-h-9 w-32 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary" />
          <button type="button" disabled={busy} className={chip}
            onClick={() => {
              const v = parseAmount(amount);
              if (v == null || v <= 0) return setError("Ödediğin tutarı rakamla yaz.");
              pay(v);
            }}>
            Kaydet
          </button>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <label className="flex items-center gap-1">
          Ödeme tarihi
          <input aria-label="Ödeme tarihi" inputMode="numeric" maxLength={10} value={date} onChange={(e) => setDate(e.target.value)}
            className="min-h-8 w-28 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary" />
        </label>
        <label className="flex items-center gap-1">
          hesap
          <select aria-label="Ödemenin çıktığı hesap" value={fromId} onChange={(e) => setFromId(e.target.value)}
            className="min-h-8 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary">
            {accountChoices(accounts, [], { cards: false, baseOnly: true }).map((o) => <option key={o.value ?? "default"} value={o.value ?? ""}>{o.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => setOpen(false)} className="ml-auto font-semibold text-primary">Vazgeç</button>
      </div>
      {error ? <p role="alert" className="text-xs text-accent-text">{error}</p> : null}
    </div>
  );
}
