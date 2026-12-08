"use client";

import {
  entryErrorMessage, rateName, rateShortName, setRateWatchlist, toggleCode, type MarketRate, type RateAlert, type WatchedRate,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { RateAlertsPanel } from "@/components/rate-alerts";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

function Change({ pct }: { pct: number | null }) {
  const { f } = useI18n();
  if (pct == null) return null;
  const up = pct > 0;
  const flat = pct === 0;
  return (
    <span className={`text-xs font-semibold tabular-nums ${flat ? "text-muted" : up ? "text-primary" : "text-accent-text"}`}>
      {flat ? "■" : up ? "▲" : "▼"} {f.percent(Math.abs(pct) / 100, 2)}
    </span>
  );
}

/** Özet: seçilen döviz ve altın kurları; "Düzenle" ile hangi kurların görüneceği seçilir */
export function RatesCard({ rates, all, alerts, isPro }: { rates: WatchedRate[]; all: MarketRate[]; alerts: RateAlert[]; isPro: boolean }) {
  const router = useRouter();
  const i18n = useI18n();
  const { t, f } = i18n;
  const [editing, setEditing] = useState(false);
  // null: kapalı; "": liste; kod: o kur için yeni alarm formu
  const [alarm, setAlarm] = useState<string | null>(null);
  const waiting = new Set(alerts.filter((a) => !a.triggered_at).map((a) => a.code));
  const [codes, setCodes] = useState<string[]>(() => rates.map((r) => r.code));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = rates.reduce<string | null>((d, r) => (!d || r.rate_date > d ? r.rate_date : d), null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await setRateWatchlist(createClient(), codes);
      setEditing(false);
      router.refresh();
    } catch (err) {
      setError(t.msg(entryErrorMessage(err)));
    } finally {
      setBusy(false);
    }
  }

  if (!all.length) return null;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5" aria-label={t("rates.title")}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{t("rates.title")}</h2>
        <span className="flex items-center gap-1">
          <button type="button" aria-expanded={alarm != null} onClick={() => { setEditing(false); setAlarm((a) => (a == null ? "" : null)); }}
            className="flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-primary underline-offset-2 hover:underline">
            <svg aria-hidden viewBox="0 0 24 24" className="size-3.5"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            {alarm != null ? t("rates.alert.close") : `${t("rates.alert.title")}${waiting.size ? ` · ${f.number(alerts.filter((a) => !a.triggered_at).length)}` : ""}`}
            {!isPro ? <span className="rounded-full bg-accent px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-white no-underline">PRO</span> : null}
          </button>
          <button type="button" onClick={() => { setAlarm(null); setCodes(rates.map((r) => r.code)); setEditing((e) => !e); }}
            className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary underline-offset-2 hover:underline">
            {editing ? t("common.close") : t("common.edit")}
          </button>
        </span>
      </div>

      {rates.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {rates.map((r) => (
            <li key={r.code} className="flex flex-col gap-0.5 rounded-xl bg-surface-alt px-3 py-2.5">
              <span className="flex items-center gap-1 truncate text-xs text-muted" title={rateName(r, i18n)}>
                <span className="truncate">{rateShortName(r, i18n)}{r.kind === "fx" ? ` · ${rateName(r, i18n)}` : ""}</span>
                {waiting.has(r.code) ? <svg role="img" aria-label={t("rates.alert.isSet")} viewBox="0 0 24 24" className="size-3 shrink-0 text-primary"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4h4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
              </span>
              <span className="font-display text-lg font-semibold tabular-nums">{f.rate(r.price)}</span>
              <Change pct={r.change_pct} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t("rates.pickHint")}</p>
      )}
      <p className="text-xs text-muted">
        {t("rates.source")}{latest ? ` · ${f.shortDate(latest)}` : ""}. {t("rates.updated")}
      </p>

      {alarm != null ? (
        <RateAlertsPanel key={alarm} alerts={alerts} all={all} isPro={isPro} draftCode={alarm || null} onClose={() => setAlarm(null)} />
      ) : null}

      {editing ? (
        <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
          {(["gold", "fx"] as const).map((kind) => (
            <fieldset key={kind} className="flex flex-col gap-1.5">
              <legend className="mb-1 text-xs font-semibold text-muted">{kind === "fx" ? t("rates.fx") : t("rates.gold")}</legend>
              <div className="flex flex-wrap gap-2">
                {all.filter((r) => r.kind === kind).map((r) => {
                  const on = codes.includes(r.code);
                  return (
                    <label key={r.code} className={`flex min-h-9 cursor-pointer items-center rounded-full border px-3 text-sm has-focus-visible:ring-2 has-focus-visible:ring-primary ${on ? "border-primary bg-primary-soft font-semibold text-primary-strong" : "border-line"}`}>
                      <input type="checkbox" className="sr-only" checked={on} onChange={() => setCodes((c) => toggleCode(c, r.code))} />
                      {rateName(r, i18n)}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy} onClick={save} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-60">{t("common.save")}</button>
            <span className="text-xs text-muted">{t("rates.selected", { n: codes.length, max: 12 })}</span>
          </div>
          {error ? <p role="alert" className="text-sm text-accent-text">{error}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
