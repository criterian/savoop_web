"use client";

import { createIntent, type Msg } from "@savoop/core";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";

export interface SearchOption {
  /** boş string: "seçilmedi / varsayılan" */
  value: string;
  label: string;
  /** satırın altında küçük açıklama (ör. "Vadesiz hesap", "•••• 1234") */
  hint?: string;
  /** aynı grup adını taşıyanlar bir başlık altında */
  group?: string;
}

const SEP = " › ";
/** display: listede gösterilen kısa ad; children: seçilince alt seçeneklere inilir */
type Item = { o: SearchOption; display?: string; children?: number; selectedChild?: string };

/** Aksanları sadeleştirir: "Ulaşım" → "ulasim", "Café" → "cafe"; arama iki yazımı da bulur */
const fold = (s: string) =>
  s.replace(/İ/g, "i").toLowerCase().replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");

/**
 * Aranabilir açılır liste (combobox). Uzun hesap, kart, kategori ve para birimi listeleri için.
 * Klavye: ↑/↓ ile gez, Enter seç, Esc kapat; yazdıkça süzer.
 */
export function SearchSelect({
  name, label, value, options, onChange, error, hint, placeholder, searchPlaceholder, disabled, onCreate, createNoun, createParents, nested,
}: {
  name: string; label: string; value: string; options: SearchOption[]; onChange: (v: string) => void;
  error?: string | Msg | null; hint?: string; placeholder?: string; searchPlaceholder?: string; disabled?: boolean;
  /** Verilirse aranan ad listede yoksa "ekle" satırı çıkar; yeni değeri döner (hata mesajı fırlatabilir) */
  onCreate?: (name: string, parent: string | null) => Promise<string>;
  /** Ekle satırında kullanılan ad, ör. "kategori" */
  createNoun?: string;
  /** Verilirse yeni kayıt bunlardan birinin altına da eklenebilir (alt kategori); "Üst > Alt" yazımı da çalışır */
  createParents?: { value: string; label: string }[];
  /** "Üst › Alt" etiketli seçenekler iki adımda seçilir: önce üst, sonra alt (aramada düz liste) */
  nested?: boolean;
}) {
  const { t } = useI18n();
  const errorText = error ? (typeof error === "string" ? error : t.msg(error)) : null;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // Altta yer yoksa liste yukarı açılır
  const [dropUp, setDropUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const selected = options.find((o) => o.value === value);

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const typed = query.trim();
  // Alt kategori için üst seçimi bekleniyorsa eklenecek ad
  const [pickParentFor, setPickParentFor] = useState<string | null>(null);
  // Aynı ad zaten varsa ekle satırı çıkmaz; "Üst > Alt" yazılırsa doğrudan o üstün altına
  const intent = onCreate ? createIntent(typed, createParents ?? [], options.map((o) => o.label)) : null;
  const canCreate = !!intent;

  async function create(name: string, parent: string | null) {
    if (!onCreate || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const v = await onCreate(name, parent);
      onChange(v);
      setOpen(false);
      button.current?.focus();
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : t("search.addFailed"));
    } finally {
      setCreating(false);
    }
  }

  // İki adımlı seçimde açık olan üst seçenek
  const [drill, setDrill] = useState<string | null>(null);

  const hits = useMemo<Item[]>(() => {
    const q = fold(query.trim());
    if (nested && !q) {
      const childrenOf = (label: string) => options.filter((o) => o.label.startsWith(label + SEP));
      if (drill) {
        const parent = options.find((o) => o.label === drill);
        return [
          ...(parent ? [{ o: parent, display: `${drill} (genel)` }] : []),
          ...childrenOf(drill).map((o) => ({ o, display: o.label.slice(drill.length + SEP.length) })),
        ];
      }
      const selectedLabel = options.find((o) => o.value === value)?.label;
      return options.filter((o) => !o.label.includes(SEP)).map((o) => ({
        o, children: childrenOf(o.label).length || undefined,
        selectedChild: selectedLabel?.startsWith(o.label + SEP) ? selectedLabel.slice(o.label.length + SEP.length) : undefined,
      }));
    }
    return (q ? options.filter((o) => fold(`${o.label} ${o.hint ?? ""} ${o.group ?? ""}`).includes(q)) : options).map((o) => ({ o }));
  }, [options, query, nested, drill, value]);

  const goDrill = (label: string | null) => {
    setDrill(label);
    setActive(0);
  };

  // Dışarı tıklanınca kapanır
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const openList = () => {
    if (disabled) return;
    setQuery("");
    setCreateError(null);
    setPickParentFor(null);
    // Seçili bir alt seçenek varsa liste doğrudan onun üstünde açılır
    const sel = options.find((o) => o.value === value);
    setDrill(nested && sel?.label.includes(SEP) ? sel.label.split(SEP)[0]! : null);
    setActive(nested ? 0 : Math.max(0, options.findIndex((o) => o.value === value)));
    const r = button.current?.getBoundingClientRect();
    setDropUp(!!r && window.innerHeight - r.bottom < 340 && r.top > window.innerHeight - r.bottom);
    setOpen(true);
  };
  const choose = (o: SearchOption) => {
    onChange(o.value);
    setOpen(false);
    button.current?.focus();
  };
  const pick = (it: Item) => (it.children ? goDrill(it.o.label) : choose(it.o));
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "ArrowRight" && !query && hits[active]?.children) { e.preventDefault(); goDrill(hits[active].o.label); }
    else if ((e.key === "ArrowLeft" || e.key === "Backspace") && !query && drill) { e.preventDefault(); goDrill(null); }
    else if (e.key === "Enter") { e.preventDefault(); if (hits[active]) pick(hits[active]); else if (intent) create(intent.name, intent.parent?.value ?? null); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); button.current?.focus(); }
  };

  return (
    <div ref={root} className="flex flex-col gap-1.5">
      <span id={`${name}-label`} className="text-sm font-semibold">{label}</span>
      <div className="relative">
      <button
        ref={button} type="button" id={name} name={name} disabled={disabled}
        aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${name}-label ${name}`}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => { if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) { e.preventDefault(); openList(); } }}
        className={`flex min-h-12 w-full items-center gap-2 rounded-xl border bg-surface px-3.5 text-start text-base outline-none focus:ring-2 focus:ring-primary disabled:opacity-60 ${errorText ? "border-accent" : "border-line"}`}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`truncate ${selected ? "" : "text-muted"}`}>{selected?.label ?? placeholder ?? t("search.choose")}</span>
          {selected?.hint ? <span className="truncate text-xs text-muted">{selected.hint}</span> : null}
        </span>
        <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-muted"><path d="M4 6l4-3 4 3M4 10l4 3 4-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>

      {open ? (
        <div className={`absolute left-0 right-0 z-30 flex max-h-80 overflow-hidden rounded-xl border border-line bg-surface shadow-lg ${dropUp ? "bottom-full mb-1 flex-col-reverse" : "top-full mt-1 flex-col"}`}>
          <div className="border-b border-line p-2">
            <input
              autoFocus value={query} placeholder={searchPlaceholder ?? t("search.search")} aria-label={searchPlaceholder ?? t("search.search")}
              role="combobox" aria-controls={listId} aria-expanded aria-autocomplete="list"
              aria-activedescendant={hits[active] ? `${listId}-${active}` : undefined}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKey}
              className="min-h-10 w-full rounded-lg border border-line bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          {pickParentFor ? (
            <div className="flex flex-col border-b border-line p-1">
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                <span className="font-semibold">{t("search.whichParent", { name: pickParentFor })}</span>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setPickParentFor(null)} className="font-semibold text-primary">Geri</button>
              </div>
              <div className="max-h-48 overflow-y-auto">
                {(createParents ?? []).map((p) => (
                  <button key={p.value} type="button" disabled={creating} onMouseDown={(e) => e.preventDefault()} onClick={() => create(pickParentFor, p.value)}
                    className="block w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-surface-alt disabled:opacity-60">
                    {p.label}
                  </button>
                ))}
              </div>
              {creating ? <p className="px-3 pb-1 text-xs text-muted">{t("search.adding")}</p> : null}
              {createError ? <p role="alert" className="px-3 pb-1 text-xs text-accent-text">{createError}</p> : null}
            </div>
          ) : intent ? (
            <div className="border-b border-line p-1">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => create(intent.name, intent.parent?.value ?? null)} disabled={creating}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm font-semibold text-primary hover:bg-surface-alt disabled:opacity-60">
                <span aria-hidden className="grid size-6 place-items-center rounded-full bg-primary-soft text-primary-strong">+</span>
                {creating ? t("search.adding") : intent.parent ? t("search.addUnder", { name: intent.name, parent: intent.parent.label }) : t("search.addNamed", { name: intent.name, noun: createNoun ?? t("search.option") })}
              </button>
              {!intent.parent && createParents?.length ? (
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setCreateError(null); setPickParentFor(intent.name); }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm font-semibold text-primary hover:bg-surface-alt">
                  <span aria-hidden className="grid size-6 place-items-center rounded-full bg-primary-soft text-primary-strong">↳</span>
                  {t("search.addAsSub", { name: intent.name, noun: createNoun ?? t("search.option") })}
                </button>
              ) : null}
              {createError ? <p role="alert" className="px-3 pb-1 text-xs text-accent-text">{createError}</p> : null}
            </div>
          ) : null}
          {nested && drill && !typed && !pickParentFor ? (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => goDrill(null)}
              className="flex items-center gap-2 border-b border-line px-3 py-2 text-start text-sm hover:bg-surface-alt">
              <span className="font-semibold text-primary"><span className="inline-block rtl:rotate-180">‹</span> {t("search.all")}</span>
              <span className="font-semibold">{drill}</span>
            </button>
          ) : null}
          <ul id={listId} role="listbox" aria-label={label} className="overflow-y-auto py-1">
            {hits.length ? hits.map((it, i) => {
              const o = it.o;
              const header = o.group && o.group !== hits[i - 1]?.o.group;
              const on = o.value === value;
              return (
                <li key={`${o.value}-${i}`} role="presentation">
                  {header ? <span className="block px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">{o.group}</span> : null}
                  <div
                    id={`${listId}-${i}`} role="option" aria-selected={on}
                    onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(it)}
                    className={`flex cursor-pointer items-center gap-2 px-3 py-2 ${i === active ? "bg-surface-alt" : ""}`}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={`truncate text-sm ${on || it.selectedChild ? "font-semibold text-primary" : ""}`}>{it.display ?? o.label}</span>
                      {o.hint ? <span className="truncate text-xs text-muted">{o.hint}</span> : null}
                      {it.children ? (
                        <span className="truncate text-xs text-muted">{it.selectedChild ? `${t("search.selected", { name: it.selectedChild })} · ` : ""}{t("search.subCount", { count: it.children })}</span>
                      ) : null}
                    </span>
                    {on ? <span aria-hidden className="text-primary">✓</span> : null}
                    {it.children ? <span aria-hidden className="text-muted">›</span> : null}
                  </div>
                </li>
              );
            }) : canCreate ? null : <li className="px-3 py-4 text-center text-sm text-muted">{t("search.noResults", { query })}</li>}
            {onCreate && !typed ? <li role="presentation" className="px-3 py-2 text-center text-xs text-muted">{t("search.createHint")}{createParents?.length ? ` ${t("search.createSubHint")}` : ""}</li> : null}
          </ul>
        </div>
      ) : null}
      </div>
      {errorText ? <span role="alert" className="text-xs text-accent-text">{errorText}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </div>
  );
}
