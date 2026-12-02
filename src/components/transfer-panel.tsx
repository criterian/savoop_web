"use client";

import {
  emptyUnifiedTransfer, entryErrorMessage, executeTransfer, needsCounterAmount, suggestAmount, targetKey, transferSources, transferTargetGroup,
  validateUnifiedTransfer, type TransferTarget, type TransferTargetKind, type UnifiedTransferForm as Form,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { money, shortDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

const selectCls = (err?: string) =>
  `min-h-12 rounded-xl border bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary ${err ? "border-accent" : "border-line"}`;

const kinds: TransferTargetKind[] = ["account", "card", "loan", "debt"];

function optionLabel(t: TransferTarget) {
  if (t.kind === "account") return `${t.name} · ${t.detail} · ${money(t.amount ?? 0, t.currency)}`;
  if (t.kind === "card") return `${t.name} · ${t.detail}${t.due_date ? ` · son ödeme ${shortDate(t.due_date)}` : ""}`;
  if (t.kind === "loan") return `${t.name} · taksit ${money(t.amount ?? 0, t.currency)}${t.due_date ? ` · ${shortDate(t.due_date)}` : ""}`;
  return `${t.name} · kalan ${money(t.amount ?? 0, t.currency)}`;
}

/** Tek formda: hesaba transfer, kart borcu, kredi taksiti ya da kişiye borç ödemesi */
export function TransferPanel({ targets, today, initialTarget, title = "Transfer / ödeme" }: {
  targets: TransferTarget[]; today: string; initialTarget?: string | null; title?: string;
}) {
  const router = useRouter();
  const sources = transferSources(targets);
  const initial = (): Form => {
    const from = sources.find((a) => a.detail === "Vadesiz")?.id ?? sources[0]?.id ?? null;
    const target = initialTarget && targets.some((t) => targetKey(t) === initialTarget) ? initialTarget : null;
    const fromCur = sources.find((a) => a.id === from)?.currency;
    return { ...emptyUnifiedTransfer(today, from, target), amount: suggestAmount(targets.find((t) => targetKey(t) === target), fromCur) };
  };
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const target = targets.find((t) => targetKey(t) === form.target);
  const from = sources.find((s) => s.id === form.fromId);
  const counter = needsCounterAmount(from, target);
  const unit = (c?: string) => (!c || c === "TRY" ? "₺" : c);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateUnifiedTransfer(form, targets);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      const done = await executeTransfer(createClient(), r.value);
      setForm({ ...initial(), fromId: form.fromId });
      setMsg({ text: done, tone: "info" });
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (!sources.length) {
    return <Notice>Transfer için önce bir nakit ya da vadesiz hesap ekle.</Notice>;
  }

  return (
    <form id="transfer" onSubmit={submit} noValidate className="flex scroll-mt-6 flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Nereden</span>
          <select name="tr-from" value={form.fromId ?? ""} className={selectCls(errors.fromId)}
            onChange={(e) => setForm((f) => ({ ...f, fromId: e.target.value || null }))}>
            {sources.map((a) => <option key={a.id} value={a.id}>{a.name} · {money(a.amount ?? 0, a.currency)}</option>)}
          </select>
          {errors.fromId ? <span className="text-xs text-accent-text">{errors.fromId}</span> : null}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Nereye</span>
          <select name="tr-target" value={form.target ?? ""} className={selectCls(errors.target)}
            onChange={(e) => {
              const key = e.target.value || null;
              setForm((f) => ({ ...f, target: key, amount: suggestAmount(targets.find((t) => targetKey(t) === key), from?.currency) || (key?.startsWith("account:") ? f.amount : "") }));
            }}>
            <option value="">Seç</option>
            {kinds.map((k) => {
              const list = targets.filter((t) => t.kind === k && !(k === "account" && t.id === form.fromId));
              return list.length ? (
                <optgroup key={k} label={transferTargetGroup[k]}>
                  {list.map((t) => <option key={targetKey(t)} value={targetKey(t)}>{optionLabel(t)}</option>)}
                </optgroup>
              ) : null;
            })}
          </select>
          {errors.target ? <span className="text-xs text-accent-text">{errors.target}</span> : null}
          {!targets.some((t) => !(t.kind === "account" && t.id === form.fromId)) ? (
            <span className="text-xs text-muted">Gönderilecek yer yok: başka bir hesap, kart, kredi ya da kişiye borç ekleyince burada görünür.</span>
          ) : null}
        </label>
        <Field label={`Tutar (${unit(from?.currency)})`} name="tr-amount" placeholder={target?.kind === "loan" ? (from && from.currency !== target.currency ? "Boşsa taksitin güncel TL karşılığı" : "Boşsa taksit tutarı") : "ör. 2.000"} inputMode="decimal"
          value={form.amount} error={errors.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
          hint={target?.kind === "card" ? "Ödenmemiş ekstrelere son ödeme tarihi en yakın olandan başlayarak dağıtılır." : target?.kind === "loan" ? "Sıradaki taksit ödendi olarak işaretlenir." : undefined} />
        {counter ? (
          <Field label={`${target!.name} hesabına geçen (${unit(target!.currency)})`} name="tr-counter" placeholder="Bankanın çevirdiği tutar" inputMode="decimal"
            value={form.counterAmount} error={errors.counterAmount} onChange={(e) => setForm((f) => ({ ...f, counterAmount: e.target.value }))}
            hint="Para birimleri farklı: döviz alım/satımında bankanın uyguladığı kurla geçen tutar." />
        ) : null}
        <Field label="Tarih" name="tr-date" placeholder="GG.AA.YYYY" inputMode="numeric" maxLength={10} value={form.date} error={errors.date}
          onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
        {target?.kind === "account" ? (
          <Field label="Not (isteğe bağlı)" name="tr-note" placeholder="ör. ATM" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
        ) : null}
      </div>
      {from && target ? (
        <p className="text-sm text-muted">
          <span className="font-semibold text-ink">{from.name}</span> → <span className="font-semibold text-ink">{target.name}</span>
          {target.kind === "card" ? " (kart ödemesi)" : target.kind === "loan" ? " (kredi taksiti)" : target.kind === "debt" ? " (borç ödemesi)" : " (hesaplar arası)"}
        </p>
      ) : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Button type="submit" busy={busy}>{target && target.kind !== "account" ? "Öde" : "Aktar"}</Button>
      </div>
    </form>
  );
}
