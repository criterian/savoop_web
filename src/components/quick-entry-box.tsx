"use client";

import { draftToExpenseForm, QuickEntryError, quickEntryMessage, runQuickEntry, type ExpenseForm } from "@savoop/core";
import Link from "next/link";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

const pad = (n: number) => String(n).padStart(2, "0");
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const localNow = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Pro: tek cümleyle formu doldurur ("Dün Migros'ta 850 TL, Bonus'la").
 * Hiçbir şey kaydedilmez; dolan formu kullanıcı kontrol edip kaydeder.
 */
export function QuickEntryBox({ budgetId, isPro, onDraft }: {
  budgetId: string; isPro: boolean; onDraft: (form: ExpenseForm, note: string) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Harcama formunun içinde durduğu için kendi <form>'u yok; Enter ve düğme burada ele alınır
  async function fill() {
    if (!isPro) return setError(quickEntryMessage.pro_required);
    if (text.trim().length < 2 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const d = await runQuickEntry((name, options) => supabase.functions.invoke(name, options), budgetId, text, localToday(), localNow());
      if (d.question && d.amount == null) return setError(d.question);
      onDraft(draftToExpenseForm(d), d.question ?? `Yapay zekâ doldurdu; kontrol edip kaydet. Bu ay ${d.remaining} hakkın kaldı.`);
      setText("");
    } catch (err) {
      setError(quickEntryMessage[err instanceof QuickEntryError ? err.code : "failed"]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="group" className="flex flex-col gap-2 rounded-xl border border-primary bg-primary-soft p-3" aria-label="Yazarak doldur">
      <span className="flex items-center gap-2 text-sm font-semibold text-primary-strong">
        <svg aria-hidden viewBox="0 0 24 24" className="size-4"><path fill="currentColor" d="M12 2l1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2zm7 11l.9 2.6L22.5 17l-2.6.9L19 20.5l-.9-2.6L15.5 17l2.6-.9L19 13zM5 14l.7 1.8 1.8.7-1.8.7L5 19l-.7-1.8L2.5 16.5l1.8-.7L5 14z" /></svg>
        Yazarak doldur
        <span className={`ml-auto rounded-full px-2 py-0.5 text-[0.625rem] font-bold tracking-wider text-white ${isPro ? "bg-primary" : "bg-accent"}`}>PRO</span>
      </span>
      <div className="flex gap-2">
        <input
          aria-label="Harcamayı ya da geliri tek cümleyle yaz" value={text} maxLength={300} disabled={busy}
          onChange={(e) => { setText(e.target.value); setError(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); fill(); } }}
          placeholder="ör. Dün Migros'ta 850 TL, Bonus'la"
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        <button type="button" onClick={fill} disabled={busy || text.trim().length < 2} aria-busy={busy || undefined}
          className="min-h-11 shrink-0 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-60">
          {busy ? "Dolduruluyor…" : "Doldur"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-accent-text">
          {error}{!isPro ? <> <Link href="/settings#uyelik" className="font-semibold underline">Üyeliği incele</Link></> : null}
        </p>
      ) : (
        <p className="text-xs text-primary-strong">Tutar, hesap, kategori, tarih ve saati senin yerine seçer. Örnek: “Bugün öğle yemeği 320 lira”, “Eski telefonu 7.500 TL’ye sattım”.</p>
      )}
    </div>
  );
}
