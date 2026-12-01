"use client";

import { addTransfer, emptyTransferForm, entryErrorMessage, validateTransfer, type AccountRow, type TransferForm as Form } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

const selectCls = (err?: string) =>
  `min-h-12 rounded-xl border bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary ${err ? "border-accent" : "border-line"}`;

export function TransferForm({ accounts, today }: { accounts: AccountRow[]; today: string }) {
  const router = useRouter();
  const initial = (): Form => ({
    ...emptyTransferForm(today),
    fromId: accounts.find((a) => a.kind === "bank")?.id ?? accounts[0]?.id ?? null,
    toId: accounts.find((a) => a.kind === "cash")?.id ?? accounts[1]?.id ?? null,
  });
  const [form, setForm] = useState<Form>(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateTransfer(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      await addTransfer(createClient(), r.value);
      setForm(initial());
      setMsg({ text: "Aktarıldı.", tone: "info" });
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  const select = (k: "fromId" | "toId", label: string) => (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <select name={`tr-${k}`} value={form[k] ?? ""} className={selectCls(errors[k])} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value || null }))}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      {errors[k] ? <span className="text-xs text-accent-text">{errors[k]}</span> : null}
    </label>
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">Transfer</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {select("fromId", "Nereden")}
        {select("toId", "Nereye")}
        <Field label="Tutar (₺)" name="tr-amount" placeholder="ör. 2.000" inputMode="decimal" value={form.amount} error={errors.amount}
          onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
        <Field label="Tarih" name="tr-date" placeholder="GG.AA.YYYY" inputMode="numeric" maxLength={10} value={form.date} error={errors.date}
          onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Button type="submit" busy={busy}>Aktar</Button>
      </div>
    </form>
  );
}
