import Link from "next/link";
import { netWorthSides, type I18n, type NetWorth, type NetWorthSide } from "@savoop/core";

import { getI18n } from "@/i18n/server";

/**
 * Ana sayfa: toplam varlık ve toplam borç yan yana iki çubuk (aynı ölçek), altında kalemleri.
 * Renk yalnızca tarafı ayırır; her çubuğun adı ve tutarı yazılı, kalemler metin olarak listelenir.
 */
export async function NetWorthChart({ nw }: { nw: NetWorth }) {
  const i18n = await getI18n();
  const { t, f } = i18n;
  const { assets, debts, scale } = netWorthSides(nw);
  if (!assets.total && !debts.total) return null;
  const ratio = assets.total > 0 ? debts.total / assets.total : null;

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5" aria-labelledby="nw-title">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <h2 id="nw-title" className="text-sm font-semibold">{t("netWorth.title")}</h2>
          <span className="text-xs text-muted">
            {ratio == null ? t("netWorth.noAssets") : debts.total ? t("netWorth.ratio", { pct: f.percent(ratio) }) : t("netWorth.noDebt")}
          </span>
        </div>
        <Link href="/wealth" className="flex flex-col items-end">
          <span className="text-xs text-muted">{t("netWorth.net")}</span>
          <span className={`font-display text-2xl font-semibold tabular-nums ${nw.total < 0 ? "text-accent-text" : ""}`}>{f.money(nw.total)}</span>
        </Link>
      </div>
      <Bar title={t("netWorth.assets")} empty={t("netWorth.assetsEmpty")} side={assets} scale={scale} color="bg-chart-assets" i18n={i18n} />
      <Bar title={t("netWorth.debts")} empty={t("netWorth.debtsEmpty")} side={debts} scale={scale} color="bg-chart-debts" i18n={i18n} />
    </section>
  );
}

function Bar({ title, empty, side, scale, color, i18n: { t, f } }: { title: string; empty: string; side: NetWorthSide; scale: number; color: string; i18n: I18n }) {
  const width = side.total > 0 ? Math.max(1.5, (side.total / scale) * 100) : 0;
  const items = side.items.map((i) => ({ ...i, label: t(i.labelKey) }));
  const tip = items.length ? items.map((i) => `${i.label}: ${f.money(i.amount)}`).join(" · ") : t("netWorth.noRecords");
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden className={`size-2.5 rounded-sm ${color}`} />
          {title}
        </span>
        <span className="text-sm font-semibold tabular-nums">{f.money(side.total)}</span>
      </div>
      {/* Üzerine gelince ya da odaklanınca kalemler balonda görünür */}
      <div tabIndex={0} aria-label={`${title}: ${f.money(side.total)}. ${tip}`}
        className="group relative h-3 rounded-full bg-surface-alt outline-none focus-visible:ring-2 focus-visible:ring-primary">
        {width ? <div className={`h-full rounded-[4px] ${color}`} style={{ width: `${width}%` }} /> : null}
        <div role="tooltip"
          className="pointer-events-none absolute bottom-full start-0 z-20 mb-2 hidden w-max max-w-[min(22rem,80vw)] rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg group-hover:block group-focus-visible:block">
          <span className="block font-semibold">{title} · {f.money(side.total)}</span>
          {items.map((i) => (
            <span key={i.part} className="flex justify-between gap-4 text-muted">
              <span>{i.label}</span><span className="tabular-nums text-ink">{f.money(i.amount)}</span>
            </span>
          ))}
        </div>
      </div>
      {items.length ? (
        <ul className="grid gap-x-6 gap-y-0.5 text-xs sm:grid-cols-2">
          {items.map((i) => (
            <li key={i.part} className="flex justify-between gap-3 text-muted">
              <span>{i.label}</span>
              <span className="tabular-nums text-ink">{f.money(i.amount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-xs text-muted">{empty}</span>
      )}
    </div>
  );
}
