"use client";

import {
  deleteGoal, emptyGoalForm, entryErrorMessage, goalFormFrom, saveGoal, validateGoal, type GoalForm as Form, type GoalRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";

export function GoalForm({ budgetId, accounts, editing }: { budgetId: string; accounts: { id: string; name: string }[]; editing?: GoalRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? goalFormFrom(editing) : emptyGoalForm()));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "name" | "target" | "targetDate" | "saved" | "note") => ({
    name: `goal-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/wealth");
      else {
        setForm(emptyGoalForm());
        setMsg({ text: done, tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateGoal(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => saveGoal(createClient(), budgetId, r.value, editing?.id), `${r.value.name} hedefi eklendi.`);
  }

  return (
    <form id="hedef" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : "Birikim hedefi ekle"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Hedef" placeholder="ör. Yaz tatili, acil durum fonu" {...bind("name")} />
        <Field label="Hedef tutar (₺)" placeholder="ör. 50.000" inputMode="decimal" {...bind("target")} />
        <DateField label="Hedef tarih (isteğe bağlı)" hint="Girersen her ay ne kadar ayırman gerektiği hesaplanır." {...bind("targetDate")} />
        <SearchSelect
          name="goal-account" label="Hangi hesapta biriktiriyorsun?" value={form.accountId ?? ""} searchPlaceholder="Hesap ara"
          options={[{ value: "", label: "Hesaba bağlama (elle gireceğim)" }, ...accounts.map((a) => ({ value: a.id, label: a.name }))]}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
        {form.accountId ? null : <Field label="Şu ana kadar biriken (₺)" placeholder="ör. 5.000" inputMode="decimal" {...bind("saved")} />}
        <Field label="Not (isteğe bağlı)" {...bind("note")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/wealth" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
        {editing ? (
          <button type="button" disabled={busy} className="ml-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(`${editing.name} hedefi silinsin mi?`) && run(() => deleteGoal(createClient(), editing.id), "")}>
            Sil
          </button>
        ) : null}
      </div>
    </form>
  );
}
