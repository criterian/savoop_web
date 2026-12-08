"use client";

import { entryErrorMessage, inputNumber, parseDecimal, setHoldingPrice, type HoldingRow } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";

/** Satır içi fiyat güncelleme */
export function HoldingPrice({ holding }: { holding: HoldingRow }) {
  const router = useRouter();
  const { t, f } = useI18n();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(inputNumber(holding.unit_price));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-9 rounded-lg bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:bg-primary hover:text-on-primary">
        {t("wealth.holdings.price")}
      </button>
    );
  }

  async function save() {
    const p = parseDecimal(price);
    if (p == null) return setError(t("wealth.holdings.priceInvalid"));
    setBusy(true);
    setError(null);
    try {
      await setHoldingPrice(createClient(), holding.id, p);
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(t.msg(entryErrorMessage(err)));
    } finally {
      setBusy(false);
    }
  }

  const shared = holding.kind === "fx" || holding.kind === "gold";
  return (
    <div className="flex w-full flex-wrap items-center gap-2 rounded-xl bg-surface-alt p-3 text-xs text-muted">
      <span>1 {holding.unit} =</span>
      <AmountInput aria-label={t("wealth.holdings.unitPriceAria")} inputMode="decimal" decimals={6} value={price} onChange={(e) => setPrice(e.target.value)}
        className="min-h-9 w-28 rounded-lg border border-line bg-surface px-2 text-sm outline-none focus:ring-2 focus:ring-primary" />
      <span>{f.currencySymbol("TRY")}</span>
      <button type="button" disabled={busy} onClick={save} className="min-h-9 rounded-lg bg-primary px-3 text-sm font-semibold text-on-primary disabled:opacity-60">{t("common.save")}</button>
      <button type="button" onClick={() => setOpen(false)} className="font-semibold text-primary">{t("common.cancel")}</button>
      {shared ? <span className="w-full">{t("wealth.holdings.sharedPrice", { unit: holding.unit })}</span> : null}
      {error ? <span role="alert" className="w-full text-accent-text">{error}</span> : null}
    </div>
  );
}
