"use client";

import { draftToExpenseForm, QuickEntryError, quickEntryMessage, runQuickEntry, type ExpenseForm } from "@savoop/core";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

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

// Tarayıcının konuşma tanıması (Chrome, Edge, Safari); Firefox'ta yok
interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void;
}
type RecognitionCtor = new () => Recognition;
const recognitionCtor = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/**
 * Pro: tek cümleyle formu doldurur ("Dün Migros'ta 850 TL, Bonus'la").
 * Hiçbir şey kaydedilmez; dolan formu kullanıcı kontrol edip kaydeder.
 */
export function QuickEntryBox({ budgetId, isPro, onDraft, onClear }: {
  budgetId: string; isPro: boolean; onDraft: (form: ExpenseForm, note: string) => void;
  /** Yeni deneme başlarken ya da taslak çıkmadığında önceki "doldurdu" notu kaldırılır */
  onClear?: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const rec = useRef<Recognition | null>(null);

  // Tarayıcı desteği yalnızca istemcide bilinir
  useEffect(() => {
    const t = setTimeout(() => setCanListen(!!recognitionCtor()), 0);
    return () => {
      clearTimeout(t);
      rec.current?.stop();
    };
  }, []);

  function listen() {
    if (!isPro) return setError(quickEntryMessage.pro_required);
    if (listening) return rec.current?.stop();
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "tr-TR";
    r.interimResults = true;
    r.continuous = false;
    let finalText = "";
    r.onresult = (e) => {
      const parts = Array.from(e.results);
      const said = parts.map((p) => p[0].transcript).join(" ").trim();
      setText(said);
      if (parts.every((p) => p.isFinal)) finalText = said;
    };
    r.onerror = (e) => {
      setError(e.error === "not-allowed" || e.error === "service-not-allowed"
        ? "Mikrofon izni verilmedi. Tarayıcının adres çubuğundan izin verebilirsin."
        : e.error === "no-speech" ? "Ses algılanmadı. Tekrar dene." : "Ses tanınamadı. Yazarak deneyebilirsin.");
    };
    r.onend = () => {
      setListening(false);
      rec.current = null;
      // Konuşma bitince form kendiliğinden dolar
      if (finalText.trim().length >= 2) fill(finalText);
    };
    setError(null);
    setText("");
    rec.current = r;
    setListening(true);
    r.start();
  }

  // Harcama formunun içinde durduğu için kendi <form>'u yok; Enter ve düğme burada ele alınır
  async function fill(said?: string) {
    const input = said ?? text;
    if (!isPro) return setError(quickEntryMessage.pro_required);
    if (input.trim().length < 2 || busy) return;
    setBusy(true);
    setError(null);
    onClear?.();
    try {
      const supabase = createClient();
      const d = await runQuickEntry((name, options) => supabase.functions.invoke(name, options), budgetId, input, localToday(), localNow());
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
          placeholder={listening ? "Dinliyorum… konuşmayı bitirince form dolar" : "ör. Dün Migros'ta 850 TL, Bonus'la"}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        {canListen ? (
          <button type="button" onClick={listen} disabled={busy} aria-pressed={listening}
            aria-label={listening ? "Dinlemeyi bitir" : "Sesle söyle"} title={listening ? "Dinlemeyi bitir" : "Sesle söyle"}
            className={`grid min-h-11 w-11 shrink-0 place-items-center rounded-lg border ${listening ? "animate-pulse border-accent bg-accent text-white" : "border-line bg-surface text-primary-strong hover:bg-background"}`}>
            <svg aria-hidden viewBox="0 0 24 24" className="size-5"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
        ) : null}
        <button type="button" onClick={() => fill()} disabled={busy || text.trim().length < 2} aria-busy={busy || undefined}
          className="min-h-11 shrink-0 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-strong disabled:opacity-60">
          {busy ? "Dolduruluyor…" : "Doldur"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-accent-text">
          {error}{!isPro ? <> <Link href="/settings#uyelik" className="font-semibold underline">Üyeliği incele</Link></> : null}
        </p>
      ) : (
        <p className="text-xs text-primary-strong">{canListen ? "Yaz ya da mikrofona söyle; tutar" : "Tutar"}, hesap, kategori, tarih ve saati senin yerine seçer. Örnek: “Bugün öğle yemeği 320 lira”, “Eski telefonu 7.500 TL’ye sattım”.</p>
      )}
    </div>
  );
}
