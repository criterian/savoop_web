"use client";

import { amountText, type PaymentOption } from "@savoop/core";

import { useI18n } from "@/i18n/client";

/** Toplam ekstre borcu ve minimum ödeme tutarı; basınca tutar alanını doldurur, tutar elle de yazılabilir */
export function PaymentOptions({ options, value, onPick }: { options: PaymentOption[]; value: number | null; onPick: (amount: string) => void }) {
  const { t, f } = useI18n();
  return (
    <div role="group" aria-label={t("common.amount")} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.amount === value;
        return (
          <button key={o.key} type="button" aria-pressed={on} onClick={() => onPick(amountText(o.amount))}
            className={`flex min-h-12 flex-1 basis-40 flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-start focus-visible:ring-2 focus-visible:ring-primary ${on ? "border-primary bg-primary-soft text-primary-strong" : "border-line bg-surface hover:border-primary"}`}>
            <span className="text-xs">{t(o.labelKey)}</span>
            <span className="text-sm font-semibold tabular-nums">{f.money(o.amount)}</span>
          </button>
        );
      })}
    </div>
  );
}
