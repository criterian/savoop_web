import { loadBreakdown, loadLineLabels, projectionLoad, type I18n, type ProjectionItem, type ProjectionRow } from "@savoop/core";
import Link from "next/link";

/** Bu ve gelecek dönemin ödeme yükü, türlerine göre yan yana */
export function LoadBreakdown({ rows, items, i18n }: { rows: ProjectionRow[]; items: ProjectionItem[] | null; i18n: I18n }) {
  const { t, f } = i18n;
  const cell = "py-2 ps-3 text-end tabular-nums whitespace-nowrap";
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <h2 className="flex items-baseline justify-between gap-3 text-sm font-semibold">
        {t("overview.loadBreakdown")}
        <Link href="/projection" className="text-xs font-semibold text-primary">{t("projection.detail.show")}</Link>
      </h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-muted">
            <td />
            {rows.map((r, i) => (
              <th key={r.period_start} scope="col" className="pb-1 ps-3 text-end font-normal">
                <span className="block font-semibold text-ink">{t(i === 0 ? "projection.thisPeriod" : "overview.nextPeriod")}</span>
                <span className="hidden sm:block">{f.shortDate(r.period_start)} – {f.shortDate(r.period_end)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loadBreakdown(rows, items).map((l) => (
            <tr key={l.key} className="border-t border-line">
              <th scope="row" className="py-2 text-start font-normal">{t(loadLineLabels[l.key])}</th>
              {l.amounts.map((a, i) => <td key={i} className={`${cell} ${a ? "" : "text-muted"}`}>{f.money(a)}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-line font-semibold">
            <th scope="row" className="py-2 text-start">{t("projection.totalLoad")}</th>
            {rows.map((r) => <td key={r.period_start} className={cell}>{f.money(projectionLoad(r))}</td>)}
          </tr>
        </tfoot>
      </table>
      <p className="text-xs text-muted">{t("overview.loadNote")}</p>
    </section>
  );
}
