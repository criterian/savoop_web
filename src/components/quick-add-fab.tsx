"use client";

import { useEffect, useRef, useState } from "react";

/** Günlük hareketler büyük, tanımlar küçük; her biri ilgili sayfanın formuna götürür */
const moves = [
  { label: "Harcama", hint: "nakit ya da kart", href: "/spending#duzenle", primary: true },
  { label: "Gelir", hint: "tek seferlik", href: "/spending?tur=gelir#duzenle" },
  { label: "Taksitli alışveriş", hint: "kartla", href: "/installments#duzenle" },
  { label: "Transfer / ödeme", hint: "kart, kredi, hesap", href: "/transfer#transfer" },
  { label: "Borç verdim / aldım", hint: "kişiler arası", href: "/debts#duzenle" },
  { label: "Planlı / muhtemel", hint: "ileri tarihli", href: "/planned#duzenle" },
];
const definitions = [
  { label: "Düzenli gelir", href: "/recurring#duzenle" },
  { label: "Sabit gider", href: "/recurring#duzenle" },
  { label: "Abonelik", href: "/bills?yeni=abonelik#duzenle" },
  { label: "Fatura", href: "/bills?yeni=fatura#duzenle" },
  { label: "Hesap", href: "/accounts#duzenle" },
  { label: "Kredi kartı", href: "/cards#duzenle" },
  { label: "Kredi", href: "/loans#duzenle" },
  { label: "Vadeli hesap", href: "/wealth#vadeli" },
];

/** Her sayfada sağ altta "+" düğmesi; mobildeki işlem panelinin web karşılığı */
export function QuickAddFab() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3 md:bottom-8 md:right-8">
      {open ? (
        <div role="menu" aria-label="Ne eklemek istiyorsun?"
          className="flex w-[min(22rem,calc(100vw-2.5rem))] flex-col gap-3 rounded-2xl border border-line bg-background p-4 shadow-xl">
          <span className="text-sm font-semibold">Ne eklemek istiyorsun?</span>
          <div className="grid grid-cols-2 gap-2">
            {moves.map((m, i) => (
              <a key={m.label} role="menuitem" href={m.href} onClick={() => setOpen(false)}
                className={`flex min-h-14 flex-col justify-center rounded-xl border px-3 py-2 ${m.primary
                  ? "col-span-2 border-primary bg-primary text-on-primary hover:bg-primary-strong"
                  : `border-line bg-surface hover:bg-surface-alt ${i === moves.length - 1 && i % 2 === 1 ? "col-span-2" : ""}`}`}>
                <span className="text-sm font-semibold">{m.label}</span>
                <span className={`text-xs ${m.primary ? "opacity-80" : "text-muted"}`}>{m.hint}</span>
              </a>
            ))}
          </div>
          <span className="text-xs text-muted">Tanımla</span>
          <div className="flex flex-wrap gap-2">
            {definitions.map((d) => (
              <a key={d.label} role="menuitem" href={d.href} onClick={() => setOpen(false)}
                className="flex min-h-9 items-center rounded-full border border-line bg-surface px-3 text-xs font-semibold hover:bg-surface-alt">
                + {d.label}
              </a>
            ))}
          </div>
        </div>
      ) : null}
      <button
        ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={open ? "Kapat" : "Yeni işlem"}
        onClick={() => setOpen((o) => !o)}
        className="grid size-14 place-items-center rounded-full bg-accent text-white shadow-lg transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/40"
      >
        <svg aria-hidden viewBox="0 0 24 24" className={`size-6 transition-transform ${open ? "rotate-45" : ""}`}>
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
