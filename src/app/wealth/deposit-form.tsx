"use client";

import {
  addDeposit, depositFormFrom, depositInterest, emptyDepositForm, entryErrorMessage, money, parseAmount, parseDateTR, parsePercent,
  updateDeposit, validateDeposit, type AccountRow, type DepositForm as Form, type DepositRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, DateField, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";

export function DepositForm({ budgetId, today, accounts, editing }: { budgetId: string; today: string; accounts: AccountRow[]; editing?: DepositRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? depositFormFrom(editing) : emptyDepositForm(today)));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "name" | "amount" | "rate" | "start" | "end" | "withholding") => ({
    name: `dep-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  // Canlı ön izleme
  const a = editing ? editing.balance : parseAmount(form.amount);
  const r = parsePercent(form.rate);
  const s = parseDateTR(form.start);
  const e = parseDateTR(form.end);
  const w = form.withholding.trim() ? parsePercent(form.withholding) : 0;
  const preview = a && r && s && e && e > s && w != null && !Number.isNaN(w) ? depositInterest(a, r, s, e, w) : null;

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const v = validateDeposit(form, !!editing);
    if (!v.ok) return setErrors(v.errors);
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await updateDeposit(createClient(), editing.id, v.value);
        router.push("/wealth");
      } else {
        await addDeposit(createClient(), budgetId, v.value);
        setForm(emptyDepositForm(today));
        setMsg({ text: `${v.value.name} eklendi.`, tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id="vadeli" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : "Vadeli hesap ekle"}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad (isteğe bağlı)" placeholder="ör. Garanti 32 gün" {...bind("name")} />
        {editing ? null : (
          <CurrencySelect name="dep-currency" value={form.currency} hint="Döviz mevduatı toplamlara TCMB kuruyla TL olarak eklenir."
            onChange={(currency) => setForm((f) => ({ ...f, currency, fromAccountId: accounts.find((a) => a.id === f.fromAccountId)?.currency === currency ? f.fromAccountId : null }))} />
        )}
        {editing ? null : <Field label={`Yatırılan tutar (${form.currency === "TRY" ? "₺" : form.currency})`} placeholder="ör. 100.000" inputMode="decimal" {...bind("amount")} />}
        <Field label="Yıllık faiz (%, brüt)" placeholder="ör. 45" inputMode="decimal" maxLength={6} {...bind("rate")} />
        <Field label="Stopaj (%, isteğe bağlı)" placeholder="ör. 15" inputMode="decimal" maxLength={5} hint="Bankanın faizden kestiği vergi oranı." {...bind("withholding")} />
        <DateField label="Başlangıç" {...bind("start")} />
        <DateField label="Vade tarihi" {...bind("end")} />
        {editing ? null : (
          <SearchSelect
            name="dep-from" label="Para nereden geldi?" value={form.fromAccountId ?? ""} searchPlaceholder="Hesap ara"
            options={[{ value: "", label: "Zaten vadelide (bakiye olarak gir)" },
              ...accounts.filter((ac) => ac.currency === form.currency).map((ac) => ({ value: ac.id, label: `${ac.name} hesabından aktar` }))]}
            onChange={(v) => setForm((f) => ({ ...f, fromAccountId: v || null }))}
          />
        )}
      </div>
      {preview != null ? <p className="text-sm text-muted">Vade sonunda beklenen net faiz yaklaşık <span className="font-semibold text-primary">{money(preview, form.currency)}</span>.</p> : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/wealth" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
      </div>
    </form>
  );
}
