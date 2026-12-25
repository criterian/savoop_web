"use client";

import { entryErrorMessage, moveItem, reorderAccounts, type BankBadge as Badge } from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type PointerEvent } from "react";

import { BankBadge } from "@/components/bank-badge";
import { Button, Notice } from "@/components/form";
import { useI18n } from "@/i18n/client";
import { createClient } from "@/lib/supabase/client";

/** Hesap ya da kart sırası: tutamaktan sürükle ya da oklarla taşı, sonra kaydet */
export function ReorderForm({ budgetId, items, closeHref }: { budgetId: string; items: { id: string; name: string; badge: Badge }[]; closeHref: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [rows, setRows] = useState(items);
  const [drag, setDrag] = useState<{ id: string; dy: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // sürüklemenin başladığı imleç konumu ve satır; satırlar eşit yükseklikte
  const from = useRef({ y: 0, index: 0, step: 1 });

  const down = (e: PointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0) return;
    const li = e.currentTarget.closest("li")!;
    const next = li.nextElementSibling ?? li.previousElementSibling;
    const step = next ? Math.abs(next.getBoundingClientRect().top - li.getBoundingClientRect().top) : li.offsetHeight;
    from.current = { y: e.clientY, index: rows.findIndex((r) => r.id === id), step };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, dy: 0 });
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    if (!drag) return;
    const { y, index, step } = from.current;
    const dy = e.clientY - y;
    const target = Math.max(0, Math.min(rows.length - 1, index + Math.round(dy / step)));
    setRows((l) => moveItem(l, l.findIndex((r) => r.id === drag.id), target));
    // satır yeni yerine geçtiği için imleçle arasındaki fark kalır
    setDrag({ id: drag.id, dy: dy - (target - index) * step });
  };
  const up = () => setDrag(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await reorderAccounts(createClient(), budgetId, rows.map((r) => r.id));
      router.push(closeHref);
      router.refresh();
    } catch (e) {
      setError(t.msg(entryErrorMessage(e)));
      setBusy(false);
    }
  }

  const arrow = "grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-ink disabled:opacity-30";
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-sm font-semibold">{t("accounts.reorder")}</h2>
      <p className="text-xs text-muted">{t("accounts.reorderHint")}</p>
      <ul className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <li key={r.id} style={drag?.id === r.id ? { transform: `translateY(${drag.dy}px)` } : undefined}
            className={`flex h-14 items-center gap-2 rounded-xl border bg-surface pe-2 ${drag?.id === r.id ? "relative z-10 border-primary shadow-lg" : "border-line"}`}>
            <span aria-hidden onPointerDown={(e) => down(e, r.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              className="grid h-full w-10 shrink-0 cursor-grab touch-none place-items-center text-muted active:cursor-grabbing">
              <svg viewBox="0 0 24 24" className="size-5"><path d="M5 9h14M5 15h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
            </span>
            <BankBadge badge={r.badge} size={28} />
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{r.name}</span>
            <button type="button" disabled={i === 0} aria-label={`${r.name}: ${t("accounts.moveUp")}`} onClick={() => setRows((l) => moveItem(l, i, i - 1))} className={arrow}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-4"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <button type="button" disabled={i === rows.length - 1} aria-label={`${r.name}: ${t("accounts.moveDown")}`} onClick={() => setRows((l) => moveItem(l, i, i + 1))} className={arrow}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-4"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </li>
        ))}
      </ul>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="flex items-center gap-3">
        <Button type="button" onClick={save} busy={busy}>{t("common.save")}</Button>
        <Link href={closeHref} scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </section>
  );
}
