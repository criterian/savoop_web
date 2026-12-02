"use client";

import { deleteSavedFilter, filterToQuery, sameFilter, SAVED_FILTER_MAX, saveTransactionFilter, type SavedFilter, type TransactionFilter } from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

const hrefFor = (f: TransactionFilter) => {
  const qs = new URLSearchParams(filterToQuery(f)).toString();
  return `/transactions${qs ? `?${qs}` : ""}`;
};

function ProBadge() {
  return <span className="rounded-full bg-accent px-1.5 py-0.5 text-[0.625rem] font-bold tracking-wider text-white">PRO</span>;
}

/** Pro: kayıtlı filtre çipleri, şu anki filtreyi kaydetme ve CSV indirme */
export function SavedFilters({ budgetId, filter, saved, isPro, count }: {
  budgetId: string; filter: TransactionFilter; saved: SavedFilter[]; isPro: boolean; count: number;
}) {
  const router = useRouter();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proNote, setProNote] = useState(false);
  const current = saved.find((s) => sameFilter(s.filter, filter));
  const qs = new URLSearchParams(filterToQuery(filter)).toString();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Filtreye bir ad ver.");
    setBusy(true);
    setError(null);
    try {
      await saveTransactionFilter(createClient(), budgetId, name, filter);
      setNaming(false);
      setName("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: SavedFilter) => {
    if (!confirm(`“${s.name}” filtresi silinsin mi?`)) return;
    try {
      await deleteSavedFilter(createClient(), s.id);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Silinemedi.");
    }
  };

  const btn = "flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-surface-alt";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {saved.length ? <span className="text-xs font-semibold text-muted">Kayıtlı:</span> : null}
        {saved.map((s) => {
          const on = current?.id === s.id;
          return (
            <span key={s.id} className={`flex min-h-9 items-center rounded-full border text-sm ${on ? "border-primary bg-primary-soft text-primary-strong" : "border-line bg-surface"}`}>
              <button type="button" onClick={() => router.push(hrefFor(s.filter))} aria-pressed={on}
                className={`min-h-9 rounded-l-full pl-3 pr-1.5 ${on ? "font-semibold" : "hover:bg-surface-alt"}`}>{s.name}</button>
              <button type="button" onClick={() => remove(s)} aria-label={`${s.name} filtresini sil`}
                className="min-h-9 rounded-r-full pl-1 pr-2.5 text-muted hover:text-ink">✕</button>
            </span>
          );
        })}
        {!current && !naming ? (
          <button type="button" className={btn} onClick={() => {
            if (!isPro) return setProNote(true);
            if (saved.length >= SAVED_FILTER_MAX) return setError(`En çok ${SAVED_FILTER_MAX} filtre kaydedebilirsin; önce birini sil.`);
            setNaming(true);
          }}>
            <span aria-hidden>＋</span> Filtreyi kaydet {!isPro ? <ProBadge /> : null}
          </button>
        ) : null}
        {isPro ? (
          count ? (
            <a href={`/transactions/csv${qs ? `?${qs}` : ""}`} download className={`${btn} sm:ml-auto`}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-4"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              CSV / Excel indir
            </a>
          ) : null
        ) : (
          <button type="button" className={`${btn} sm:ml-auto`} onClick={() => setProNote(true)}>CSV / Excel indir <ProBadge /></button>
        )}
      </div>

      {naming ? (
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="saved-filter-name">Filtre adı</label>
          <input id="saved-filter-name" autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="ör. Market harcamaları"
            className="min-h-10 w-64 max-w-full rounded-lg border border-line bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary" />
          <button type="submit" disabled={busy} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-60">
            {busy ? "Kaydediliyor…" : "Kaydet"}
          </button>
          <button type="button" onClick={() => { setNaming(false); setError(null); }} className="text-sm font-semibold text-primary">Vazgeç</button>
          <span className="w-full text-xs text-muted">Tarih seçimi de kaydedilir; “Bu dönem” gibi seçimler her açışta güncel döneme göre çalışır.</span>
        </form>
      ) : null}

      {error ? <p role="alert" className="text-xs text-accent-text">{error}</p> : null}
      {proNote ? (
        <p role="status" className="text-xs text-muted">
          Kayıtlı filtreler ve CSV / Excel dışa aktarma Pro üyelikte. <Link href="/settings#uyelik" className="font-semibold text-primary underline">Üyeliği incele</Link>
        </p>
      ) : null}
    </div>
  );
}
