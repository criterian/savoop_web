"use client";

import {
  alertDirectionKey, alertDistancePct, alertTargetDraft, alertTargetText, deleteRateAlert, guessDirection, RATE_ALERT_MAX,
  rateAlertErrorMessage, rateName, saveRateAlert, validateAlertTarget, type AlertDirection, type MarketRate, type RateAlert,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";


interface Draft { id?: string; code: string; direction: AlertDirection; target: string }

/** Pro: kur ve altın alarmları — liste, kurma, yeniden kurma ve silme (Kurlar kartının içinde) */
export function RateAlertsPanel({ alerts, all, isPro, draftCode, onClose }: {
  alerts: RateAlert[]; all: MarketRate[]; isPro: boolean; draftCode?: string | null; onClose: () => void;
}) {
  const router = useRouter();
  const i18n = useI18n();
  const { t, f } = i18n;
  const when = (iso: string) => new Date(iso).toLocaleString(f.tag, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const byCode = new Map(all.map((r) => [r.code, r]));
  const nameOf = (code: string) => { const r = byCode.get(code); return r ? rateName(r, i18n) : code; };
  // Hedef boş başlar: şu anki fiyat ipucu olarak görünür (yuvarlanmış fiyatla "hedefe %0" alarm kurulmasın)
  const start = (code: string, over?: Partial<Draft>): Draft => ({ code, direction: "above", target: "", ...over });
  const [draft, setDraft] = useState<Draft | null>(() => (draftCode && isPro ? start(draftCode) : null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = draft ? byCode.get(draft.code) : undefined;
  const parsed = draft ? validateAlertTarget(draft.target) : null;
  const distance = current && parsed?.ok ? alertDistancePct(current.price, parsed.value) : null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const v = validateAlertTarget(draft.target);
    if (!v.ok) return setError(t.msg(v.error));
    setBusy(true);
    setError(null);
    try {
      await saveRateAlert(createClient(), draft.code, draft.direction, v.value, draft.id);
      setDraft(null);
      router.refresh();
    } catch (err) {
      setError(t.msg(rateAlertErrorMessage(err)));
    } finally {
      setBusy(false);
    }
  }

  async function remove(a: RateAlert) {
    if (!confirm(t("rates.alert.confirmDelete", { name: `${nameOf(a.code)} ${alertTargetText(a, f)}` }))) return;
    try {
      await deleteRateAlert(createClient(), a.id);
      router.refresh();
    } catch (err) {
      setError(t.msg(rateAlertErrorMessage(err)));
    }
  }

  const input = "min-h-10 rounded-lg border border-line bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary";

  if (!isPro) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm">
        <p><b>{t("rates.alert.proTitle")}</b> {t("rates.alert.proBody")}</p>
        <p className="flex gap-3"><Link href="/settings#uyelik" className="font-semibold text-primary underline">{t("quickEntry.seeMembership")}</Link>
          <button type="button" onClick={onClose} className="font-semibold text-primary">{t("common.close")}</button></p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">{t("rates.alert.title")}</h3>
        <span className="text-xs text-muted">{alerts.length}/{RATE_ALERT_MAX}</span>
      </div>

      {alerts.length ? (
        <ul className="flex flex-col divide-y divide-line">
          {alerts.map((a) => {
            const r = byCode.get(a.code);
            const dist = alertDistancePct(r?.price, a.target);
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{nameOf(a.code)} <span className="tabular-nums">{alertTargetText(a, f)}</span></span>
                  <span className="text-xs text-muted">
                    {a.triggered_at
                      ? <>{t("rates.alert.triggered")} · {when(a.triggered_at)}{a.triggered_price ? ` · ${f.rate(a.triggered_price)}` : ""}</>
                      : <>{t("rates.alert.waiting")}{r ? ` · ${t("rates.alert.now", { price: f.rate(r.price) })}` : ""}{dist != null ? ` · ${t("rates.alert.toTarget", { pct: f.percent(dist / 100, 1) })}` : ""}</>}
                  </span>
                </span>
                {a.triggered_at ? (
                  <button type="button" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary hover:underline"
                    onClick={() => { setError(null); setDraft(start(a.code, { id: a.id, direction: a.direction })); }}>{t("rates.alert.rearm")}</button>
                ) : (
                  <button type="button" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary hover:underline"
                    onClick={() => { setError(null); setDraft({ id: a.id, code: a.code, direction: a.direction, target: alertTargetDraft(a.target, f) }); }}>{t("common.edit")}</button>
                )}
                <button type="button" onClick={() => remove(a)} aria-label={t("rates.alert.delete")} className="min-h-9 rounded-lg px-2 text-xs text-muted hover:text-ink">{t("common.delete")}</button>
              </li>
            );
          })}
        </ul>
      ) : !draft ? (
        <p className="text-sm text-muted">{t("rates.alert.empty")}</p>
      ) : null}

      {draft ? (
        <form onSubmit={save} className="flex flex-col gap-3 rounded-lg bg-surface-alt p-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold">{t("rates.alert.rate")}
              <select className={input} value={draft.code} onChange={(e) => setDraft(start(e.target.value, { id: draft.id, direction: draft.direction }))}>
                {(["gold", "fx"] as const).map((k) => (
                  <optgroup key={k} label={k === "fx" ? t("rates.fx") : t("rates.gold")}>
                    {all.filter((r) => r.kind === k).map((r) => <option key={r.code} value={r.code}>{rateName(r, i18n)}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-xs font-semibold">{t("rates.alert.when")}</legend>
              <div className="flex gap-1.5">
                {(["above", "below"] as const).map((d) => (
                  <label key={d} className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-lg border px-2 text-xs has-focus-visible:ring-2 has-focus-visible:ring-primary ${draft.direction === d ? "border-primary bg-primary-soft font-semibold text-primary-strong" : "border-line bg-background"}`}>
                    <input type="radio" className="sr-only" name="alert-direction" checked={draft.direction === d} onChange={() => setDraft({ ...draft, direction: d })} />
                    {t(alertDirectionKey[d])}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex flex-col gap-1 text-xs font-semibold">{t("rates.alert.target", { symbol: f.currencySymbol("TRY") })}
              <AmountInput className={input} inputMode="decimal" decimals={4} value={draft.target} autoFocus placeholder={current ? t("rates.alert.now", { price: alertTargetDraft(current.price, f) }) : t("rates.alert.example", { value: f.fixed(45.5, 2, false) })}
                onChange={(e) => {
                  const target = e.target.value;
                  const v = validateAlertTarget(target);
                  setDraft({ ...draft, target, direction: v.ok && current ? guessDirection(current.price, v.value) : draft.direction });
                }} />
            </label>
          </div>
          <p className="text-xs text-muted">
            {current ? <>{t(current.kind === "fx" ? "rates.alert.currentFx" : "rates.alert.currentGold", { price: f.rate(current.price) })}{distance ? ` · ${t("rates.alert.distance", { pct: f.percent(distance / 100, 1) })}` : ""}. </> : null}
            {t("rates.alert.howItWorks")}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-60">
              {busy ? t("common.saving") : draft.id ? t("rates.alert.saveRearm") : t("rates.alert.set")}
            </button>
            <button type="button" onClick={() => { setDraft(null); setError(null); }} className="text-sm font-semibold text-primary">{t("common.cancel")}</button>
          </div>
        </form>
      ) : alerts.length < RATE_ALERT_MAX && all.length ? (
        <button type="button" onClick={() => { setError(null); setDraft(start(all[0]!.code)); }}
          className="self-start min-h-10 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-primary hover:bg-surface-alt">＋ {t("rates.alert.new")}</button>
      ) : null}
      {error ? <p role="alert" className="text-sm text-accent-text">{error}</p> : null}
    </div>
  );
}
