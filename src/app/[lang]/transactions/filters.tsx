"use client";

import {
  activeFilterCount, emptyTransactionFilter, filterToQuery, formatDateTR, parseDateTR, periodPresetKey, periodPresets,
  txnKindKey, txnKinds, type PeriodPreset, type TransactionFilter, type TxnKind,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { AmountInput } from "@/components/form";

export interface FilterChoices {
  accounts: { id: string; name: string }[];
  /** "Market" ya da "Market › Manav" */
  categories: { id: string; name: string; kind: "expense" | "income" }[];
  members: { id: string; name: string }[];
}

const hrefFor = (f: TransactionFilter) => {
  const qs = new URLSearchParams(filterToQuery(f)).toString();
  return `/transactions${qs ? `?${qs}` : ""}`;
};

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onClick}
      className={`min-h-9 rounded-full border px-3 text-sm ${on ? "border-primary bg-primary-soft font-semibold text-primary-strong" : "border-line bg-surface hover:bg-surface-alt"}`}>
      {children}
    </button>
  );
}

/** Dönem çipleri, filtre paneli ve etkin filtre etiketleri; seçimler adres çubuğuna yazılır */
export function TransactionFilters({ filter, choices, from, to }: {
  filter: TransactionFilter; choices: FilterChoices; from: string | null; to: string | null;
}) {
  const router = useRouter();
  const { t, f: fmt, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<TransactionFilter>(filter);
  const go = (f: TransactionFilter) => router.push(hrefFor(f));
  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const count = activeFilterCount(filter);
  const tops = choices.categories.filter((c) => !c.name.includes(" › "));
  const subsOf = (name: string) => choices.categories.filter((c) => c.name.startsWith(name + " › "));

  const setPreset = (p: PeriodPreset) => go({
    ...filter, preset: p,
    from: p === "custom" && !filter.from ? formatDateTR(from ?? new Date().toISOString().slice(0, 10)) : filter.from,
    to: p === "custom" && !filter.to ? formatDateTR(to ?? new Date().toISOString().slice(0, 10)) : filter.to,
  });

  const tags: { label: string; next: TransactionFilter }[] = [
    ...filter.kinds.map((k) => ({ label: t(txnKindKey[k]), next: { ...filter, kinds: filter.kinds.filter((x) => x !== k) } })),
    ...filter.accounts.map((id) => ({ label: choices.accounts.find((a) => a.id === id)?.name ?? t("accounts.add"), next: { ...filter, accounts: filter.accounts.filter((x) => x !== id) } })),
    ...filter.categories.map((id) => ({ label: choices.categories.find((c) => c.id === id)?.name ?? t("entry.category"), next: { ...filter, categories: filter.categories.filter((x) => x !== id) } })),
    ...(filter.search.trim() ? [{ label: `“${filter.search.trim()}”`, next: { ...filter, search: "" } }] : []),
    ...(filter.min.trim() || filter.max.trim() ? [{ label: `${filter.min || "0"} – ${filter.max || "∞"} ${fmt.currencySymbol("TRY")}`, next: { ...filter, min: "", max: "" } }] : []),
    ...(filter.member ? [{ label: choices.members.find((m) => m.id === filter.member)?.name ?? t("debts.person"), next: { ...filter, member: null } }] : []),
  ];

  const input = "min-h-10 rounded-lg border border-line bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-expanded={open} onClick={() => { setDraft(filter); setOpen((o) => !o); }}
          className={`flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${count ? "border-primary bg-primary-soft text-primary-strong" : "border-line bg-surface hover:bg-surface-alt"}`}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-4"><path d="M4 6h16M7 12h10M10 18h4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          {t("filters.filter")}{count ? ` · ${fmt.number(count)}` : ""}
        </button>
        <div role="radiogroup" aria-label={t("filters.period")} className="flex flex-wrap gap-2">
          {periodPresets.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={filter.preset === p} onClick={() => setPreset(p)}
              className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${filter.preset === p ? "border-primary bg-primary text-on-primary" : "border-line bg-surface hover:bg-surface-alt"}`}>
              {t(periodPresetKey[p])}
            </button>
          ))}
        </div>
      </div>

      {filter.preset === "custom" ? (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold">{t("filters.from")}
            <input type="date" lang={locale} className={input} value={parseDateTR(filter.from) ?? ""} onChange={(e) => go({ ...filter, from: e.target.value ? formatDateTR(e.target.value) : "" })} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">{t("filters.to")}
            <input type="date" lang={locale} className={input} value={parseDateTR(filter.to) ?? ""} onChange={(e) => go({ ...filter, to: e.target.value ? formatDateTR(e.target.value) : "" })} />
          </label>
        </div>
      ) : null}

      {tags.length ? (
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <button key={tag.label} type="button" onClick={() => go(tag.next)} aria-label={t("filters.remove", { name: tag.label })}
              className="flex min-h-8 items-center gap-1.5 rounded-full bg-surface-alt px-3 text-xs hover:bg-line">
              {tag.label} <span aria-hidden className="text-muted">✕</span>
            </button>
          ))}
          <button type="button" onClick={() => go({ ...emptyTransactionFilter(), preset: filter.preset, from: filter.from, to: filter.to })}
            className="min-h-8 px-2 text-xs font-semibold text-primary hover:underline">{t("filters.clearAll")}</button>
        </div>
      ) : null}

      {open ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-primary bg-surface p-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">{t("common.type")}</legend>
            <div className="flex flex-wrap gap-2">
              {txnKinds.map((k) => <Chip key={k} on={draft.kinds.includes(k)} onClick={() => setDraft((d) => ({ ...d, kinds: toggle<TxnKind>(d.kinds, k) }))}>{t(txnKindKey[k])}</Chip>)}
            </div>
          </fieldset>
          {choices.accounts.length ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">{t("filters.accountOrCard")}</legend>
              <div className="flex flex-wrap gap-2">
                {choices.accounts.map((a) => <Chip key={a.id} on={draft.accounts.includes(a.id)} onClick={() => setDraft((d) => ({ ...d, accounts: toggle(d.accounts, a.id) }))}>{a.name}</Chip>)}
              </div>
            </fieldset>
          ) : null}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">{t("entry.category")} <span className="font-normal text-muted">({t("filters.categoryHint")})</span></legend>
            <div className="flex flex-wrap gap-2">
              {tops.map((c) => <Chip key={c.id} on={draft.categories.includes(c.id)} onClick={() => setDraft((d) => ({ ...d, categories: toggle(d.categories, c.id) }))}>{c.kind === "income" ? t("filters.incomeCategory", { name: c.name }) : c.name}</Chip>)}
            </div>
            {tops.filter((top) => subsOf(top.name).length && (draft.categories.includes(top.id) || subsOf(top.name).some((s) => draft.categories.includes(s.id)))).map((top) => (
              <div key={top.id} className="flex flex-wrap items-center gap-2 ps-3">
                <span className="text-xs text-muted">{t("filters.onlyWithin", { name: top.name })}</span>
                {subsOf(top.name).map((s) => (
                  <Chip key={s.id} on={draft.categories.includes(s.id)}
                    onClick={() => setDraft((d) => ({
                      ...d,
                      // Alt kategori seçilince ana kategori yerine yalnızca o süzülür
                      categories: d.categories.includes(s.id) ? d.categories.filter((x) => x !== s.id) : [...d.categories.filter((x) => x !== top.id), s.id],
                    }))}>
                    {s.name.split(" › ")[1]}
                  </Chip>
                ))}
              </div>
            ))}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-sm font-semibold">{t("filters.search")}
              <input className={input} placeholder={t("entry.expenseNotePlaceholder")} value={draft.search} onChange={(e) => setDraft((d) => ({ ...d, search: e.target.value }))} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">{t("filters.min", { unit: fmt.currencySymbol("TRY") })}
              <AmountInput className={input} inputMode="decimal" placeholder="0" value={draft.min} onChange={(e) => setDraft((d) => ({ ...d, min: e.target.value }))} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">{t("filters.max", { unit: fmt.currencySymbol("TRY") })}
              <AmountInput className={input} inputMode="decimal" placeholder={t("filters.unlimited")} value={draft.max} onChange={(e) => setDraft((d) => ({ ...d, max: e.target.value }))} />
            </label>
          </div>
          {choices.members.length > 1 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-semibold">{t("filters.member")}</legend>
              <div className="flex flex-wrap gap-2">
                {choices.members.map((m) => <Chip key={m.id} on={draft.member === m.id} onClick={() => setDraft((d) => ({ ...d, member: d.member === m.id ? null : m.id }))}>{m.name}</Chip>)}
              </div>
            </fieldset>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => { go(draft); setOpen(false); }}
              className="min-h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary-strong">{t("filters.apply")}</button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm font-semibold text-primary">{t("common.cancel")}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
