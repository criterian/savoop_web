"use client";

import { useState, useTransition } from "react";

import { sendPush } from "@/app/actions";
import type { ActionState } from "@/components/action-form";
import { buttonClass, ghostButtonClass, inputClass } from "@/components/ui";

type Filters = { languages: string[]; plan: string; platforms: string[] };

/**
 * Bildirim metni ve gönderim. Önce "Kendime deneme gönder", sonra aynı metinle "Gönder".
 * Metin değişirse deneme yeniden gerekir (veritabanı da denetler).
 */
export function PushComposer({ filters, tokens, users }: { filters: Filters; tokens: number; users: number }) {
  const [text, setText] = useState({ title_tr: "", title_en: "", body_tr: "", body_en: "" });
  const [tested, setTested] = useState<string | null>(null);
  const [state, setState] = useState<ActionState>(null);
  const [pending, start] = useTransition();
  const key = JSON.stringify(text);
  const ready = (text.title_tr || text.title_en) && (text.body_tr || text.body_en);

  const send = (test: boolean) => {
    if (!test && !window.confirm(`${users} kişiye (${tokens} cihaz) bildirim gidecek. Geri alınamaz. Gönderilsin mi?`)) return;
    start(async () => {
      const res = await sendPush({
        title: { tr: text.title_tr, en: text.title_en }, body: { tr: text.body_tr, en: text.body_en },
        languages: filters.languages, plan: filters.plan, platforms: filters.platforms, test,
      });
      setState(res);
      if (test && res?.ok) setTested(key);
    });
  };

  const field = (name: keyof typeof text, placeholder: string, max: number, area = false) => {
    const props = {
      name, placeholder, maxLength: max, value: text[name], className: inputClass,
      onChange: (e: { target: { value: string } }) => setText((t) => ({ ...t, [name]: e.target.value })),
    };
    return area ? <textarea rows={3} {...props} /> : <input {...props} />;
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <span className="block text-sm font-medium">Türkçe</span>
          {field("title_tr", "Başlık (en fazla 80)", 80)}
          {field("body_tr", "Metin (en fazla 300)", 300, true)}
        </div>
        <div className="space-y-2">
          <span className="block text-sm font-medium">İngilizce</span>
          {field("title_en", "Title (max 80)", 80)}
          {field("body_en", "Text (max 300)", 300, true)}
        </div>
      </div>
      <p className="text-xs text-muted">Diğer dillerdeki cihazlara İngilizce metin, o da yoksa Türkçe metin gider.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={!ready || pending} onClick={() => send(true)} className={ghostButtonClass}>
          {pending ? "Gönderiliyor…" : "Kendime deneme gönder"}
        </button>
        <button type="button" disabled={!ready || pending || tested !== key || !tokens} onClick={() => send(false)} className={buttonClass}>
          {tokens ? `Gönder · ${users} kişi, ${tokens} cihaz` : "Hedefte cihaz yok"}
        </button>
        {ready && tested !== key ? <span className="text-xs text-muted">Göndermeden önce bu metinle deneme yap.</span> : null}
      </div>
      {state?.error ? <p role="alert" className="text-sm text-accent-text">{state.error}</p> : null}
      {state?.ok ? <p role="status" className="text-sm text-ok">{state.ok}</p> : null}
    </div>
  );
}
