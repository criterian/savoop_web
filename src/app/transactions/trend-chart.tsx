"use client";

import { bucketLabel, type TrendBucket, type TrendPoint } from "@savoop/core";
import { useState } from "react";

import { money } from "@/lib/format";

const bucketName: Record<TrendBucket, string> = { day: "Günlük", week: "Haftalık", month: "Aylık" };

/**
 * Zaman içinde gider ve gelir: her dilimde yan yana iki ince çubuk, aynı ölçek.
 * Üzerine gelince ya da klavyeyle odaklanınca dilimin değerleri gösterilir.
 */
export function TrendChart({ bucket, points }: { bucket: TrendBucket; points: TrendPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  if (!points.some((p) => p.expense > 0 || p.income > 0)) return null;
  const max = Math.max(1, ...points.map((p) => Math.max(p.expense, p.income)));
  const yearChanges = points[0]!.start.slice(0, 4) !== points[points.length - 1]!.start.slice(0, 4);
  const every = Math.max(1, Math.ceil(points.length / 10));
  const hasIncome = points.some((p) => p.income > 0);
  const label = (p: TrendPoint) => `${bucketLabel(p.start, bucket, yearChanges)}${bucket === "week" ? " haftası" : ""}`;
  const shown = active != null ? points[active] : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{bucketName[bucket]} gider{hasIncome ? " ve gelir" : ""}</h3>
        <span className="flex items-center gap-3 text-xs text-muted">
          <span className="flex items-center gap-1"><span aria-hidden className="size-2.5 rounded-sm bg-chart-debts" />Gider</span>
          {hasIncome ? <span className="flex items-center gap-1"><span aria-hidden className="size-2.5 rounded-sm bg-chart-assets" />Gelir</span> : null}
        </span>
      </div>
      <p className="min-h-4 text-xs text-muted" aria-live="polite">
        {shown ? <>{label(shown)}: gider <b className="text-ink">{money(shown.expense)}</b>{hasIncome ? <> · gelir <b className="text-ink">{money(shown.income)}</b></> : null}</>
          : "Değerleri görmek için bir çubuğun üzerine gel."}
      </p>
      <div className="flex h-36 items-end gap-px border-b border-line" onMouseLeave={() => setActive(null)}>
        {points.map((p, i) => (
          <button key={p.start} type="button" onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
            aria-label={`${label(p)}: gider ${money(p.expense)}${hasIncome ? `, gelir ${money(p.income)}` : ""}`}
            className={`flex h-full min-w-0 flex-1 items-end justify-center gap-px rounded-t outline-none focus-visible:ring-2 focus-visible:ring-primary ${active === i ? "bg-surface-alt" : ""}`}>
            <span className="block w-full max-w-2.5 rounded-t-[3px] bg-chart-debts" style={{ height: p.expense ? `max(2px, ${(p.expense / max) * 100}%)` : 0 }} />
            {hasIncome ? <span className="block w-full max-w-2.5 rounded-t-[3px] bg-chart-assets" style={{ height: p.income ? `max(2px, ${(p.income / max) * 100}%)` : 0 }} /> : null}
          </button>
        ))}
      </div>
      <div aria-hidden className="flex gap-px">
        {points.map((p, i) => (
          <span key={p.start} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[10px] text-muted">
            {i % every === 0 ? bucketLabel(p.start, bucket, yearChanges) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
