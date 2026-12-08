"use client";

import { planFeatures, plans, yearlySavingPct, type MessageKey } from "@savoop/core";
import { useState } from "react";
import { useI18n } from "@/i18n/client";


/** Üyelik: mevcut plan, aylık / yıllık seçimi, Ücretsiz ve Pro kartları, karşılaştırma tablosu */
export function MembershipPanel({ isPro, status, periodEnd }: { isPro: boolean; status: string; periodEnd: string | null }) {
  const { t, f } = useI18n();
  const tl = (n: number) => f.price(n, "TRY");
  const [yearly, setYearly] = useState(true);
  const [note, setNote] = useState(false);
  const pro = plans.pro;
  const saving = yearlySavingPct(pro);

  return (
    <div className="flex flex-col gap-4">
      {isPro ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-hero p-5 text-white">
          <span className="flex flex-col gap-0.5">
            <span className="text-xs text-hero-muted">{t("membership.currentPlan")}</span>
            <span className="font-display text-xl font-bold">Savoop Pro</span>
            <span className="text-xs text-hero-muted">
              {periodEnd ? t(status === "canceled" ? "membership.endsOn" : "membership.renewsOn", { date: f.longDate(periodEnd.slice(0, 10)) }) : t("membership.active")}
            </span>
          </span>
          <span className="text-xs text-hero-muted">{t("membership.manageInStore")}</span>
        </div>
      ) : (
        <>
          <div role="radiogroup" aria-label={t("membership.billingPeriod")} className="flex self-start rounded-xl bg-surface-alt p-1">
            {[{ v: false, l: t("membership.monthly") }, { v: true, l: `${t("membership.yearly")}${saving ? ` · ${t("membership.discount", { pct: f.percent(saving / 100) })}` : ""}` }].map((o) => (
              <button key={o.l} type="button" role="radio" aria-checked={yearly === o.v} onClick={() => setYearly(o.v)}
                className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition ${yearly === o.v ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
                {o.l}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-2xl border border-line bg-background p-5">
              <span className="flex items-center gap-2">
                <span className="font-display text-lg font-bold">{t(plans.free.name)}</span>
                <span className="rounded-full bg-surface-alt px-2 py-0.5 text-[0.625rem] font-bold tracking-wider text-muted">{t("membership.currentBadge")}</span>
              </span>
              <span className="text-xs text-muted">{t(plans.free.tagline)}</span>
              <span className="mt-auto font-display text-3xl font-bold tabular-nums">{f.money(0, "TRY")}</span>
              <span className="text-xs text-muted">{t("membership.forever")}</span>
            </div>
            <div className="flex flex-col gap-2 rounded-2xl border-2 border-primary bg-surface p-5">
              <span className="flex items-center gap-2">
                <span className="font-display text-lg font-bold">{t(pro.name)}</span>
                <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[0.625rem] font-bold tracking-wider text-primary-strong">{t("membership.recommended")}</span>
              </span>
              <span className="text-xs text-muted">{t(pro.tagline)}</span>
              <span className="flex items-baseline gap-1">
                <span className="font-display text-3xl font-bold tabular-nums">{tl(yearly ? pro.yearly! : pro.monthly!)}</span>
                <span className="text-xs text-muted">/ {t(yearly ? "membership.perYear" : "membership.perMonth")}</span>
              </span>
              <span className="text-xs text-muted">{yearly ? t("membership.perMonthEquivalent", { amount: tl(pro.yearly! / 12) }) : t("membership.cancelAnytime")}</span>
              <button type="button" onClick={() => setNote(true)}
                className="mt-1 min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong">
                {t("membership.goPro")}
              </button>
            </div>
          </div>
          {note ? (
            <p role="status" className="rounded-xl bg-primary-soft p-3 text-sm text-primary-strong">
              {t("membership.comingSoon")}
            </p>
          ) : null}
        </>
      )}

      <div className="overflow-hidden rounded-2xl border border-line">
        <table className="w-full text-sm">
          <caption className="sr-only">{t("membership.compareCaption")}</caption>
          <thead className="bg-surface-alt text-xs text-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-start font-semibold">{t("membership.feature.header")}</th>
              <th scope="col" className="w-24 px-2 py-2.5 text-center font-semibold">{t(plans.free.name)}</th>
              <th scope="col" className="w-24 px-2 py-2.5 text-center font-bold text-primary">Pro</th>
            </tr>
          </thead>
          <tbody>
            {planFeatures.map((p) => (
              <tr key={p.label} className="border-t border-line">
                <th scope="row" className="px-4 py-2.5 text-start font-normal">{t(p.label)}</th>
                <td className="px-2 py-2.5 text-center"><Cell v={p.free} /></td>
                <td className="px-2 py-2.5 text-center"><Cell v={p.pro} strong /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Cell({ v, strong }: { v: boolean | MessageKey; strong?: boolean }) {
  const { t } = useI18n();
  if (typeof v === "string") return <span className={strong ? "font-semibold" : ""}>{t(v)}</span>;
  return v ? (
    <svg role="img" aria-label={t("membership.included")} viewBox="0 0 20 20" className={`mx-auto size-5 ${strong ? "text-primary" : "text-muted"}`}>
      <circle cx="10" cy="10" r="9" fill="currentColor" />
      <path d="M6 10.5l2.5 2.5L14 7.5" fill="none" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <span role="img" aria-label={t("membership.notIncluded")} className="text-line">—</span>
  );
}
