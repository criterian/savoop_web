"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

export interface SearchOption {
  /** boş string: "seçilmedi / varsayılan" */
  value: string;
  label: string;
  /** satırın altında küçük açıklama (ör. "Vadesiz hesap", "•••• 1234") */
  hint?: string;
  /** aynı grup adını taşıyanlar bir başlık altında */
  group?: string;
}

/** Türkçe harfleri sadeleştirir: "Ulaşım" → "ulasim"; arama iki yazımı da bulur */
const fold = (s: string) =>
  s.toLocaleLowerCase("tr-TR").replace(/[çğıöşüâî]/g, (ch) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i" })[ch] ?? ch);

/**
 * Aranabilir açılır liste (combobox). Uzun hesap, kart, kategori ve para birimi listeleri için.
 * Klavye: ↑/↓ ile gez, Enter seç, Esc kapat; yazdıkça süzer.
 */
export function SearchSelect({
  name, label, value, options, onChange, error, hint, placeholder = "Seç", searchPlaceholder = "Ara", disabled, onCreate, createNoun = "seçenek",
}: {
  name: string; label: string; value: string; options: SearchOption[]; onChange: (v: string) => void;
  error?: string | null; hint?: string; placeholder?: string; searchPlaceholder?: string; disabled?: boolean;
  /** Verilirse aranan ad listede yoksa "ekle" satırı çıkar; yeni değeri döner (hata mesajı fırlatabilir) */
  onCreate?: (name: string) => Promise<string>;
  /** Ekle satırında kullanılan ad, ör. "kategori" */
  createNoun?: string;
}) {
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
  // Aynı ad (Türkçe harf farkı gözetmeden) zaten varsa ekle satırı çıkmaz
  const canCreate = !!onCreate && typed.length >= 2 && !options.some((o) => fold(o.label.split(" › ").pop() ?? o.label) === fold(typed));

  async function create() {
    if (!onCreate || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const v = await onCreate(typed);
      onChange(v);
      setOpen(false);
      button.current?.focus();
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "Eklenemedi. Tekrar dene.");
    } finally {
      setCreating(false);
    }
  }

  const hits = useMemo(() => {
    const q = fold(query.trim());
    return q ? options.filter((o) => fold(`${o.label} ${o.hint ?? ""} ${o.group ?? ""}`).includes(q)) : options;
  }, [options, query]);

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
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    const r = button.current?.getBoundingClientRect();
    setDropUp(!!r && window.innerHeight - r.bottom < 340 && r.top > window.innerHeight - r.bottom);
    setOpen(true);
  };
  const choose = (o: SearchOption) => {
    onChange(o.value);
    setOpen(false);
    button.current?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (hits[active]) choose(hits[active]); else if (canCreate) create(); }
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
        className={`flex min-h-12 w-full items-center gap-2 rounded-xl border bg-surface px-3.5 text-left text-base outline-none focus:ring-2 focus:ring-primary disabled:opacity-60 ${error ? "border-accent" : "border-line"}`}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`truncate ${selected ? "" : "text-muted"}`}>{selected?.label ?? placeholder}</span>
          {selected?.hint ? <span className="truncate text-xs text-muted">{selected.hint}</span> : null}
        </span>
        <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-muted"><path d="M4 6l4-3 4 3M4 10l4 3 4-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>

      {open ? (
        <div className={`absolute left-0 right-0 z-30 flex max-h-80 overflow-hidden rounded-xl border border-line bg-surface shadow-lg ${dropUp ? "bottom-full mb-1 flex-col-reverse" : "top-full mt-1 flex-col"}`}>
          <div className="border-b border-line p-2">
            <input
              autoFocus value={query} placeholder={searchPlaceholder} aria-label={searchPlaceholder}
              role="combobox" aria-controls={listId} aria-expanded aria-autocomplete="list"
              aria-activedescendant={hits[active] ? `${listId}-${active}` : undefined}
              onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKey}
              className="min-h-10 w-full rounded-lg border border-line bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          {canCreate ? (
            <div className="border-b border-line p-1">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={create} disabled={creating}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-primary hover:bg-surface-alt disabled:opacity-60">
                <span aria-hidden className="grid size-6 place-items-center rounded-full bg-primary-soft text-primary-strong">+</span>
                {creating ? "Ekleniyor…" : `“${typed}” adlı ${createNoun} ekle`}
              </button>
              {createError ? <p role="alert" className="px-3 pb-1 text-xs text-accent-text">{createError}</p> : null}
            </div>
          ) : null}
          <ul id={listId} role="listbox" aria-label={label} className="overflow-y-auto py-1">
            {hits.length ? hits.map((o, i) => {
              const header = o.group && o.group !== hits[i - 1]?.group;
              const on = o.value === value;
              return (
                <li key={`${o.value}-${i}`} role="presentation">
                  {header ? <span className="block px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted">{o.group}</span> : null}
                  <div
                    id={`${listId}-${i}`} role="option" aria-selected={on}
                    onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}
                    className={`flex cursor-pointer items-center gap-2 px-3 py-2 ${i === active ? "bg-surface-alt" : ""}`}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={`truncate text-sm ${on ? "font-semibold text-primary" : ""}`}>{o.label}</span>
                      {o.hint ? <span className="truncate text-xs text-muted">{o.hint}</span> : null}
                    </span>
                    {on ? <span aria-hidden className="text-primary">✓</span> : null}
                  </div>
                </li>
              );
            }) : canCreate ? null : <li className="px-3 py-4 text-center text-sm text-muted">“{query}” için sonuç yok</li>}
            {onCreate && !typed ? <li role="presentation" className="px-3 py-2 text-center text-xs text-muted">Aradığın yoksa adını yukarıya yaz; buradan ekleyebilirsin.</li> : null}
          </ul>
        </div>
      ) : null}
      </div>
      {error ? <span role="alert" className="text-xs text-accent-text">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </div>
  );
}
