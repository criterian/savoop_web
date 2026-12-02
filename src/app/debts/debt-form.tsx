"use client";

import {
  addDebt, debtDirectionLabel, debtFormFrom, deleteDebt, emptyDebtForm, entryErrorMessage, updateDebt, validateDebt,
  type AccountRow, type DebtDirection, type DebtForm as Form, type DebtRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, DateField, Field, Notice, TimeField } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";

export function DebtForm({ budgetId, today, accounts, editing }: { budgetId: string; today: string; accounts: AccountRow[]; editing?: DebtRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? debtFormFrom(editing) : emptyDebtForm(today)));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "person" | "amount" | "issuedOn" | "issuedTime" | "dueDate" | "note") => ({
    name: `debt-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });
  const lent = form.direction === "lent";

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/debts");
      else {
        setForm(emptyDebtForm(today, form.direction));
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
    const r = validateDebt(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => (editing ? updateDebt(createClient(), editing.id, r.value) : addDebt(createClient(), budgetId, r.value)), `${r.value.person} eklendi.`);
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? `${editing.person} · düzenle` : "Borç / alacak ekle"}</h2>
      {editing ? null : (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Ne oldu?</legend>
          {(["lent", "borrowed"] as DebtDirection[]).map((d) => (
            <label key={d} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.direction === d ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
              <input type="radio" name="debt-direction" value={d} checked={form.direction === d} className="sr-only" onChange={() => setForm((f) => ({ ...f, direction: d }))} />
              {debtDirectionLabel[d]}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kişi" placeholder="ör. Ahmet" {...bind("person")} />
        <CurrencySelect name="debt-currency" value={form.currency} disabled={!!editing && editing.paid > 0}
          hint={editing && editing.paid > 0 ? "Ödemesi olan borcun para birimi değişmez." : "Döviz borcu toplamlara TCMB kuruyla TL olarak eklenir."}
          onChange={(currency) => setForm((f) => ({ ...f, currency, accountId: accounts.find((a) => a.id === f.accountId)?.currency === currency ? f.accountId : null }))} />
        <Field label={`Tutar (${form.currency === "TRY" ? "₺" : form.currency})`} placeholder="ör. 5.000" inputMode="decimal" {...bind("amount")} />
        <DateField label="Tarih" {...bind("issuedOn")} />
        <TimeField label="Saat (isteğe bağlı)" {...bind("issuedTime")} />
        <DateField label="Vade (isteğe bağlı)"
          hint={lent ? "Ne zaman geri alacaksın? Vadede hatırlatılır." : "Ne zaman ödeyeceksin? Vadede hatırlatılır."} {...bind("dueDate")} />
        <SearchSelect
          name="debt-account" label={lent ? "Para hangi hesaptan çıktı?" : "Para hangi hesaba girdi?"} value={form.accountId ?? ""} searchPlaceholder="Hesap ara"
          options={[{ value: "", label: "Hesaba yansımasın" }, ...accounts.filter((a) => a.currency === form.currency).map((a) => ({ value: a.id, label: a.name }))]}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
        <Field label="Not (isteğe bağlı)" {...bind("note")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/debts" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
        {editing ? (
          <button type="button" disabled={busy} className="ml-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(`${editing.person} kaydı silinsin mi?\n\nKayıt ve geri ödemeleri silinir; geri alınamaz.`) && run(() => deleteDebt(createClient(), editing.id), "")}>
            Sil
          </button>
        ) : null}
      </div>
    </form>
  );
}
