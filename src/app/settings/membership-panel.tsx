"use client";

import { planFeatures, plans, yearlySavingPct } from "@savoop/core";
import { useState } from "react";

const tl = (n: number) => `${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
const longDate = (iso: string) => new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });

/** Üyelik: mevcut plan, aylık / yıllık seçimi, Ücretsiz ve Pro kartları, karşılaştırma tablosu */
export function MembershipPanel({ isPro, status, periodEnd }: { isPro: boolean; status: string; periodEnd: string | null }) {
  const [yearly, setYearly] = useState(true);
  const [note, setNote] = useState(false);
  const pro = plans.pro;
  const saving = yearlySavingPct(pro);

  return (
    <div className="flex flex-col gap-4">
      {isPro ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-hero p-5 text-white">
          <span className="flex flex-col gap-0.5">
            <span className="text-xs text-hero-muted">Mevcut planın</span>
            <span className="font-display text-xl font-bold">Savoop Pro</span>
            <span className="text-xs text-hero-muted">
              {periodEnd ? `${status === "canceled" ? "Bitiş" : "Yenileme"}: ${longDate(periodEnd)}` : "Aboneliğin etkin"}
            </span>
          </span>
          <span className="text-xs text-hero-muted">Aboneliğini satın aldığın mağazadan (App Store / Google Play) yönetebilirsin.</span>
        </div>
      ) : (
        <>
          <div role="radiogroup" aria-label="Faturalama dönemi" className="flex self-start rounded-xl bg-surface-alt p-1">
            {[{ v: false, l: "Aylık" }, { v: true, l: `Yıllık${saving ? ` · %${saving} indirim` : ""}` }].map((o) => (
              <button key={o.l} type="button" role="radio" aria-checked={yearly === o.v} onClick={() => setYearly(o.v)}
                className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition ${yearly === o.v ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
                {o.l}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-2xl border border-line bg-background p-5">
              <span className="flex items-center gap-2">
                <span className="font-display text-lg font-bold">{plans.free.name}</span>
                <span className="rounded-full bg-surface-alt px-2 py-0.5 text-[0.625rem] font-bold tracking-wider text-muted">MEVCUT PLAN</span>
              </span>
              <span className="text-xs text-muted">{plans.free.tagline}</span>
              <span className="mt-auto font-display text-3xl font-bold tabular-nums">0 ₺</span>
              <span className="text-xs text-muted">Süresiz</span>
            </div>
            <div className="flex flex-col gap-2 rounded-2xl border-2 border-primary bg-surface p-5">
              <span className="flex items-center gap-2">
                <span className="font-display text-lg font-bold">{pro.name}</span>
                <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[0.625rem] font-bold tracking-wider text-primary-strong">ÖNERİLEN</span>
              </span>
              <span className="text-xs text-muted">{pro.tagline}</span>
              <span className="flex items-baseline gap-1">
                <span className="font-display text-3xl font-bold tabular-nums">{tl(yearly ? pro.yearly! : pro.monthly!)}</span>
                <span className="text-xs text-muted">/ {yearly ? "yıl" : "ay"}</span>
              </span>
              <span className="text-xs text-muted">{yearly ? `Aylık ${tl(pro.yearly! / 12)} karşılığı` : "İstediğin zaman iptal"}</span>
              <button type="button" onClick={() => setNote(true)}
                className="mt-1 min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong">
                Pro&apos;ya geç
              </button>
            </div>
          </div>
          {note ? (
            <p role="status" className="rounded-xl bg-primary-soft p-3 text-sm text-primary-strong">
              Pro çok yakında: ödeme altyapısı henüz açılmadı. Açıldığında buradan geçebileceksin; ücretsiz plandaki hiçbir veri kaybolmaz.
            </p>
          ) : null}
        </>
      )}

      <div className="overflow-hidden rounded-2xl border border-line">
        <table className="w-full text-sm">
          <caption className="sr-only">Ücretsiz ve Pro planların karşılaştırması</caption>
          <thead className="bg-surface-alt text-xs text-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-left font-semibold">Özellik</th>
              <th scope="col" className="w-24 px-2 py-2.5 text-center font-semibold">Ücretsiz</th>
              <th scope="col" className="w-24 px-2 py-2.5 text-center font-bold text-primary">Pro</th>
            </tr>
          </thead>
          <tbody>
            {planFeatures.map((f) => (
              <tr key={f.label} className="border-t border-line">
                <th scope="row" className="px-4 py-2.5 text-left font-normal">{f.label}</th>
                <td className="px-2 py-2.5 text-center"><Cell v={f.free} /></td>
                <td className="px-2 py-2.5 text-center"><Cell v={f.pro} strong /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Cell({ v, strong }: { v: boolean | string; strong?: boolean }) {
  if (typeof v === "string") return <span className={strong ? "font-semibold" : ""}>{v}</span>;
  return v ? (
    <svg role="img" aria-label="Var" viewBox="0 0 20 20" className={`mx-auto size-5 ${strong ? "text-primary" : "text-muted"}`}>
      <circle cx="10" cy="10" r="9" fill="currentColor" />
      <path d="M6 10.5l2.5 2.5L14 7.5" fill="none" stroke="var(--surface)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <span role="img" aria-label="Yok" className="text-line">—</span>
  );
}
