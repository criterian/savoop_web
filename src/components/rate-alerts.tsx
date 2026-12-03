"use client";

import {
  alertDirectionLabel, alertDistancePct, alertTargetDraft, alertTargetText, deleteRateAlert, guessDirection, RATE_ALERT_MAX,
  rateText, saveRateAlert, validateAlertTarget, type AlertDirection, type MarketRate, type RateAlert,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

const when = (iso: string) => new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

interface Draft { id?: string; code: string; direction: AlertDirection; target: string }

/** Pro: kur ve altın alarmları — liste, kurma, yeniden kurma ve silme (Kurlar kartının içinde) */
export function RateAlertsPanel({ alerts, all, isPro, draftCode, onClose }: {
  alerts: RateAlert[]; all: MarketRate[]; isPro: boolean; draftCode?: string | null; onClose: () => void;
}) {
  const router = useRouter();
  const byCode = new Map(all.map((r) => [r.code, r]));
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
    if (!v.ok) return setError(v.error);
    setBusy(true);
    setError(null);
    try {
      await saveRateAlert(createClient(), draft.code, draft.direction, v.value, draft.id);
      setDraft(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(a: RateAlert) {
    if (!confirm(`${byCode.get(a.code)?.name ?? a.code} ${alertTargetText(a)} alarmı silinsin mi?`)) return;
    try {
      await deleteRateAlert(createClient(), a.id);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Silinemedi.");
    }
  }

  const input = "min-h-10 rounded-lg border border-line bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary";

  if (!isPro) {
    return (
      <div className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm">
        <p><b>Kur ve altın alarmları Pro üyelikte.</b> Dolar ya da gram altın belirlediğin fiyatın üstüne çıkınca ya da altına inince telefonuna bildirim gelir.</p>
        <p className="flex gap-3"><Link href="/settings#uyelik" className="font-semibold text-primary underline">Üyeliği incele</Link>
          <button type="button" onClick={onClose} className="font-semibold text-primary">Kapat</button></p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold">Alarmlar</h3>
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
                  <span className="font-semibold">{r?.name ?? a.code} <span className="tabular-nums">{alertTargetText(a)}</span></span>
                  <span className="text-xs text-muted">
                    {a.triggered_at
                      ? <>Tetiklendi · {when(a.triggered_at)}{a.triggered_price ? ` · ${rateText(a.triggered_price)}` : ""}</>
                      : <>Bekliyor{r ? ` · şu an ${rateText(r.price)}` : ""}{dist != null ? ` · hedefe %${dist.toLocaleString("tr-TR")}` : ""}</>}
                  </span>
                </span>
                {a.triggered_at ? (
                  <button type="button" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary hover:underline"
                    onClick={() => { setError(null); setDraft(start(a.code, { id: a.id, direction: a.direction })); }}>Yeniden kur</button>
                ) : (
                  <button type="button" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary hover:underline"
                    onClick={() => { setError(null); setDraft({ id: a.id, code: a.code, direction: a.direction, target: alertTargetDraft(a.target) }); }}>Düzenle</button>
                )}
                <button type="button" onClick={() => remove(a)} aria-label="Alarmı sil" className="min-h-9 rounded-lg px-2 text-xs text-muted hover:text-ink">Sil</button>
              </li>
            );
          })}
        </ul>
      ) : !draft ? (
        <p className="text-sm text-muted">Henüz alarm yok. Bir kur belirlediğin fiyatın üstüne çıkınca ya da altına inince telefonuna bildirim gelsin.</p>
      ) : null}

      {draft ? (
        <form onSubmit={save} className="flex flex-col gap-3 rounded-lg bg-surface-alt p-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-semibold">Kur
              <select className={input} value={draft.code} onChange={(e) => setDraft(start(e.target.value, { id: draft.id, direction: draft.direction }))}>
                {(["gold", "fx"] as const).map((k) => (
                  <optgroup key={k} label={k === "fx" ? "Döviz" : "Altın ve gümüş"}>
                    {all.filter((r) => r.kind === k).map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-xs font-semibold">Ne zaman</legend>
              <div className="flex gap-1.5">
                {(["above", "below"] as const).map((d) => (
                  <label key={d} className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-lg border px-2 text-xs has-focus-visible:ring-2 has-focus-visible:ring-primary ${draft.direction === d ? "border-primary bg-primary-soft font-semibold text-primary-strong" : "border-line bg-background"}`}>
                    <input type="radio" className="sr-only" name="alert-direction" checked={draft.direction === d} onChange={() => setDraft({ ...draft, direction: d })} />
                    {alertDirectionLabel[d]}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex flex-col gap-1 text-xs font-semibold">Hedef fiyat (₺)
              <input className={input} inputMode="decimal" value={draft.target} autoFocus placeholder={current ? `şu an ${alertTargetDraft(current.price)}` : "ör. 45,50"}
                onChange={(e) => {
                  const target = e.target.value;
                  const v = validateAlertTarget(target);
                  setDraft({ ...draft, target, direction: v.ok && current ? guessDirection(current.price, v.value) : draft.direction });
                }} />
            </label>
          </div>
          <p className="text-xs text-muted">
            {current ? <>Şu an {rateText(current.price)} ({current.kind === "fx" ? "TCMB alış" : "piyasa alış"}){distance ? ` · hedef %${distance.toLocaleString("tr-TR")} uzakta` : ""}. </> : null}
            Kurlar saatte bir kontrol edilir; alarm bir kez çalar. Bildirim telefondaki Savoop&apos;a gelir.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={busy} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-60">
              {busy ? "Kaydediliyor…" : draft.id ? "Kaydet ve yeniden kur" : "Alarmı kur"}
            </button>
            <button type="button" onClick={() => { setDraft(null); setError(null); }} className="text-sm font-semibold text-primary">Vazgeç</button>
          </div>
        </form>
      ) : alerts.length < RATE_ALERT_MAX && all.length ? (
        <button type="button" onClick={() => { setError(null); setDraft(start(all[0]!.code)); }}
          className="self-start min-h-10 rounded-xl border border-line bg-surface px-4 text-sm font-semibold text-primary hover:bg-surface-alt">＋ Yeni alarm</button>
      ) : null}
      {error ? <p role="alert" className="text-sm text-accent-text">{error}</p> : null}
    </div>
  );
}
