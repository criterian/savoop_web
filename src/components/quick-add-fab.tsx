"use client";

import Link from "next/link";
import type { MessageKey } from "@savoop/core";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";

/** Yalnızca hareketler (para hareket ettiren kayıtlar); her biri ilgili sayfanın formuna götürür. Tanımlar menüde. */
const moves: { label: MessageKey; hint: MessageKey; href: string; primary?: boolean }[] = [
  { label: "quickAdd.entry", hint: "quickAdd.entryHint", href: "/spending#duzenle", primary: true },
  { label: "quickAdd.installment", hint: "quickAdd.installmentHint", href: "/installments#duzenle" },
  { label: "quickAdd.transfer", hint: "quickAdd.transferHint", href: "/transfer#transfer" },
  { label: "quickAdd.debt", hint: "quickAdd.debtHint", href: "/debts#duzenle" },
  { label: "quickAdd.planned", hint: "quickAdd.plannedHint", href: "/planned#duzenle" },
];

/** Her sayfada sağ altta "+" düğmesi; mobildeki işlem panelinin web karşılığı */
export function QuickAddFab() {
  const { t } = useI18n();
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
    <div ref={root} className="fixed bottom-5 end-5 z-40 flex flex-col items-end gap-3 md:bottom-8 md:end-8">
      {open ? (
        <div role="menu" aria-label={t("quickAdd.title")}
          className="flex w-[min(22rem,calc(100vw-2.5rem))] flex-col gap-3 rounded-2xl border border-line bg-background p-4 shadow-xl">
          <span className="text-sm font-semibold">{t("quickAdd.title")}</span>
          <div className="grid grid-cols-2 gap-2">
            {moves.map((m, i) => (
              <Link key={m.label} role="menuitem" href={m.href} onClick={() => setOpen(false)}
                className={`flex min-h-14 flex-col justify-center rounded-xl border px-3 py-2 ${m.primary
                  ? "col-span-2 border-primary bg-primary text-on-primary hover:bg-primary-strong"
                  : `border-line bg-surface hover:bg-surface-alt ${i === moves.length - 1 && i % 2 === 1 ? "col-span-2" : ""}`}`}>
                <span className="text-sm font-semibold">{t(m.label)}</span>
                <span className={`text-xs ${m.primary ? "opacity-80" : "text-muted"}`}>{t(m.hint)}</span>
              </Link>
            ))}
          </div>
          <Link href="/accounts" onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-xs hover:bg-surface-alt">
            <span className="flex-1"><span className="font-semibold">{t("quickAdd.defineTitle")}</span>
              <span className="block text-muted">{t("quickAdd.defineHint")}</span></span>
            <span aria-hidden className="text-muted rtl:rotate-180">›</span>
          </Link>
        </div>
      ) : null}
      <button
        ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={open ? t("common.close") : t("quickAdd.open")}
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
