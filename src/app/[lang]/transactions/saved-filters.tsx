"use client";

import { deleteSavedFilter, filterToQuery, sameFilter, SAVED_FILTER_MAX, saveTransactionFilter, type SavedFilter, type TransactionFilter, savedFilterErrorMessage } from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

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
  const { t } = useI18n();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proNote, setProNote] = useState(false);
  const current = saved.find((s) => sameFilter(s.filter, filter));
  const qs = new URLSearchParams(filterToQuery(filter)).toString();

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError(t("transactions.savedFilters.nameRequired"));
    setBusy(true);
    setError(null);
    try {
      await saveTransactionFilter(createClient(), budgetId, name, filter);
      setNaming(false);
      setName("");
      router.refresh();
    } catch (err) {
      setError(t.msg(savedFilterErrorMessage(err)));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: SavedFilter) => {
    if (!confirm(t("transactions.savedFilters.confirmDelete", { name: s.name }))) return;
    try {
      await deleteSavedFilter(createClient(), s.id);
      router.refresh();
    } catch (err) {
      setError(t.msg(savedFilterErrorMessage(err)));
    }
  };

  const btn = "flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-sm font-semibold hover:bg-surface-alt";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {saved.length ? <span className="text-xs font-semibold text-muted">{t("transactions.savedFilters.saved")}</span> : null}
        {saved.map((s) => {
          const on = current?.id === s.id;
          return (
            <span key={s.id} className={`flex min-h-9 items-center rounded-full border text-sm ${on ? "border-primary bg-primary-soft text-primary-strong" : "border-line bg-surface"}`}>
              <button type="button" onClick={() => router.push(hrefFor(s.filter))} aria-pressed={on}
                className={`min-h-9 rounded-s-full ps-3 pe-1.5 ${on ? "font-semibold" : "hover:bg-surface-alt"}`}>{s.name}</button>
              <button type="button" onClick={() => remove(s)} aria-label={t("transactions.savedFilters.deleteAria", { name: s.name })}
                className="min-h-9 rounded-e-full ps-1 pe-2.5 text-muted hover:text-ink">✕</button>
            </span>
          );
        })}
        {!current && !naming ? (
          <button type="button" className={btn} onClick={() => {
            if (!isPro) return setProNote(true);
            if (saved.length >= SAVED_FILTER_MAX) return setError(t("transactions.savedFilters.limit", { max: SAVED_FILTER_MAX }));
            setNaming(true);
          }}>
            <span aria-hidden>＋</span> {t("transactions.savedFilters.save")} {!isPro ? <ProBadge /> : null}
          </button>
        ) : null}
        {isPro ? (
          count ? (
            <a href={`/transactions/csv${qs ? `?${qs}` : ""}`} download className={`${btn} sm:ms-auto`}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-4"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              {t("transactions.savedFilters.download")}
            </a>
          ) : null
        ) : (
          <button type="button" className={`${btn} sm:ms-auto`} onClick={() => setProNote(true)}>{t("transactions.savedFilters.download")} <ProBadge /></button>
        )}
      </div>

      {naming ? (
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="saved-filter-name">{t("transactions.savedFilters.name")}</label>
          <input id="saved-filter-name" autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("transactions.savedFilters.namePlaceholder")}
            className="min-h-10 w-64 max-w-full rounded-lg border border-line bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary" />
          <button type="submit" disabled={busy} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-60">
            {busy ? t("common.saving") : t("common.save")}
          </button>
          <button type="button" onClick={() => { setNaming(false); setError(null); }} className="text-sm font-semibold text-primary">{t("common.cancel")}</button>
          <span className="w-full text-xs text-muted">{t("transactions.savedFilters.hint")}</span>
        </form>
      ) : null}

      {error ? <p role="alert" className="text-xs text-accent-text">{error}</p> : null}
      {proNote ? (
        <p role="status" className="text-xs text-muted">
          {t("transactions.savedFilters.proNote")} <Link href="/settings#uyelik" className="font-semibold text-primary underline">{t("transactions.savedFilters.seeMembership")}</Link>
        </p>
      ) : null}
    </div>
  );
}
