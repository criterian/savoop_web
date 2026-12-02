"use client";

import {
  accountFormFrom, accountKindLabel, addAccount, deleteAccount, emptyAccountForm, entryErrorMessage, updateAccount,
  validateAccount, type AccountForm as Form, type AccountRow, type LiquidKind,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

export function AccountForm({ budgetId, editing }: { budgetId: string; editing?: AccountRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? accountFormFrom(editing) : emptyAccountForm("bank")));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "name" | "balance" | "overdraftLimit" | "overdraftRate") => ({
    name: `acc-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });
  const bank = form.kind === "bank";
  const cur = form.currency === "TRY" ? "₺" : form.currency;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateAccount(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await updateAccount(createClient(), editing, r.value);
        router.push("/accounts");
      } else {
        await addAccount(createClient(), budgetId, r.value);
        setForm(emptyAccountForm(form.kind));
        setMsg({ text: `${r.value.name} eklendi.`, tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing) return;
    if (!window.confirm(`${editing.name} silinsin mi?\n\nBu hesaptaki harcama ve transferler de silinir; bu hesaptan ödenen düzenli kalemler varsayılan hesaba geçer. Geri alınamaz.`)) return;
    setBusy(true);
    try {
      await deleteAccount(createClient(), editing.id);
      router.push("/accounts");
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
      setBusy(false);
    }
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : "Hesap ekle"}</h2>
      {editing ? null : (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Tür</legend>
          {(["bank", "cash"] as LiquidKind[]).map((k) => (
            <label key={k} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.kind === k ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
              <input type="radio" name="acc-kind" value={k} checked={form.kind === k} className="sr-only" onChange={() => setForm((f) => ({ ...f, kind: k }))} />
              {accountKindLabel[k]}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad" placeholder={bank ? "ör. Garanti vadesiz" : "ör. Cüzdan"} {...bind("name")} />
        <CurrencySelect name="acc-currency" value={form.currency} onChange={(currency) => setForm((f) => ({ ...f, currency }))}
          hint={editing ? "Hareketi olan hesabın para birimi değişmez." : "Döviz hesabının bakiyesi toplamlara TCMB kuruyla TL olarak eklenir."} />
        <Field label={`Güncel bakiye (${cur})`} placeholder="ör. 12.500" inputMode="decimal" {...bind("balance")}
          hint={bank ? "Banka uygulamandaki rakam. KMH kullanıyorsan başına - koy." : "Şu an elindeki nakit."} />
        {bank ? (
          <>
            <Field label={`KMH limiti (isteğe bağlı, ${cur})`} placeholder="Kredili mevduat yoksa boş bırak" inputMode="decimal" {...bind("overdraftLimit")} />
            <Field label="KMH aylık faizi (isteğe bağlı, %)" placeholder="ör. 4,25" inputMode="decimal" maxLength={6} {...bind("overdraftRate")} />
          </>
        ) : null}
      </div>
      {editing ? <Notice>Bakiyeyi değiştirirsen hesap bu rakama eşitlenir; geçmiş işlemler korunur.</Notice> : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? (
          <>
            <Link href="/accounts" className="text-sm font-semibold text-primary">Vazgeç</Link>
            <button type="button" onClick={remove} disabled={busy} className="ml-auto text-sm font-semibold text-accent-text hover:underline">Hesabı sil</button>
          </>
        ) : null}
      </div>
    </form>
  );
}
