"use client";

import {
  addLoan, closeLoan, deleteLoan, emptyLoanForm, entryErrorMessage, formatDateTR, impliedMonthlyRate, loanFormFrom, loanKindLabel,
  loanPayment, loanSummary, money, parseAmount, parseDateTR, parsePercent, updateLoan, validateLoan,
  type AccountRow, type LoanForm as Form, type LoanKind, type LoanRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

const pct = (r: number) => `%${String(Math.round(r * 10000) / 100).replace(".", ",")}`;

export function LoanForm({ budgetId, today, accounts, editing }: { budgetId: string; today: string; accounts: AccountRow[]; editing?: LoanRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? loanFormFrom(editing) : emptyLoanForm(today)));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const summary = editing ? loanSummary(editing) : null;
  const [closeAmount, setCloseAmount] = useState(summary ? String(Math.round(summary.remainingPrincipal)) : "");
  const [closeDate, setCloseDate] = useState(formatDateTR(today));
  const bind = (k: "name" | "lender" | "principal" | "payment" | "rate" | "term" | "firstDue") => ({
    name: `loan-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });
  const defaultId = accounts.find((a) => a.is_default)?.id ?? "";
  // Taksit TL hesaptan ya da kredinin para birimindeki hesaptan ödenir
  const payable = accounts.filter((a) => a.currency === "TRY" || a.currency === form.currency);
  const cur = form.currency === "TRY" ? "₺" : form.currency;
  const accCur = accounts.find((a) => a.id === (form.accountId ?? defaultId))?.currency ?? "TRY";

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/loans");
      else {
        setForm(emptyLoanForm(today));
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
    const r = validateLoan(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => (editing ? updateLoan(createClient(), editing.id, r.value) : addLoan(createClient(), budgetId, r.value)), `${r.value.name} eklendi.`);
  }

  const P = parseAmount(form.principal);
  const N = Number(form.term);
  const A = parseAmount(form.payment);
  const R = parsePercent(form.rate);
  let preview: string | null = null;
  if (P && N > 0 && N <= 480) {
    if (A) preview = `Aylık faiz yaklaşık ${pct(impliedMonthlyRate(P, A, N))} · toplam geri ödeme ${money(A * N, form.currency)} · faiz ${money(A * N - P, form.currency)}`;
    else if (R != null && !Number.isNaN(R)) preview = `Taksit ${money(loanPayment(P, R, N), form.currency)} · toplam geri ödeme ${money(loanPayment(P, R, N) * N, form.currency)}`;
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : "Kredi ekle"}</h2>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Tür</legend>
        {(["consumer", "vehicle", "mortgage", "other"] as LoanKind[]).map((k) => (
          <label key={k} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.kind === k ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
            <input type="radio" name="loan-kind" value={k} checked={form.kind === k} className="sr-only" onChange={() => setForm((f) => ({ ...f, kind: k }))} />
            {loanKindLabel[k]}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad (isteğe bağlı)" placeholder={`ör. ${loanKindLabel[form.kind]} kredisi`} {...bind("name")} />
        <Field label="Banka (isteğe bağlı)" placeholder="ör. Garanti" {...bind("lender")} />
        {editing ? null : (
          <CurrencySelect name="loan-currency" value={form.currency} hint="Döviz kredisinin taksitleri projeksiyona TCMB kuruyla TL olarak girer."
            onChange={(currency) => setForm((f) => ({ ...f, currency, accountId: accounts.find((a) => a.id === f.accountId && (a.currency === "TRY" || a.currency === currency)) ? f.accountId : null }))} />
        )}
        <Field label={`Çekilen tutar (${cur})`} placeholder="ör. 100.000" inputMode="decimal" {...bind("principal")} />
        <Field label="Vade (ay)" placeholder="ör. 36" inputMode="numeric" maxLength={3} {...bind("term")} />
        <Field label={`Aylık taksit (${cur})`} placeholder="Banka tablosundaki tutar" inputMode="decimal" hint="Bilmiyorsan boş bırak ve aylık faizi gir." {...bind("payment")} />
        <Field label="Aylık faiz (isteğe bağlı, %, vergiler dahil)" placeholder="ör. 3,99" inputMode="decimal" maxLength={6} {...bind("rate")} />
        <Field label="İlk taksit tarihi" placeholder="GG.AA.YYYY" inputMode="numeric" maxLength={10} disabled={!!editing}
          hint={editing ? "Vade ve başlangıç değişecekse krediyi silip yeniden ekle." : "Ödemeye başladıysan ilk taksidin tarihini yaz; geçmiş taksitler ödenmiş sayılır."} {...bind("firstDue")} />
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Hangi hesaptan ödeniyor?</span>
          <select name="loan-account" value={form.accountId ?? defaultId} onChange={(e) => setForm((f) => ({ ...f, accountId: e.target.value || null }))}
            className="min-h-12 rounded-xl border border-line bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary">
            {payable.length ? payable.map((a) => <option key={a.id} value={a.id}>{a.currency === "TRY" ? a.name : `${a.name} (${a.currency})`}</option>) : <option value="">Banka / nakit</option>}
          </select>
        </label>
      </div>
      {preview ? <p className="text-sm text-muted">{preview}</p> : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/loans" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
        {editing ? (
          <button type="button" disabled={busy} className="ml-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(`${editing.name} silinsin mi?\n\nKredi ve planlı taksitleri silinir. Yanlış girişi düzeltmek içindir; geri alınamaz.`) && run(() => deleteLoan(createClient(), editing.id), "")}>
            Krediyi sil
          </button>
        ) : null}
      </div>
      {editing && !editing.closed_on && summary ? (
        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <h3 className="text-sm font-semibold">Erken kapama</h3>
          <p className="text-xs text-muted">Kalan anapara yaklaşık {money(summary.remainingPrincipal, form.currency)}. Banka erken kapama ücreti ekleyebilir; ödediğin tutarı yaz.</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={`Kapama tutarı (${accCur === "TRY" ? "₺" : accCur})`} name="close-amount" inputMode="decimal" value={closeAmount} onChange={(e) => setCloseAmount(e.target.value)} />
            <Field label="Kapama tarihi" name="close-date" inputMode="numeric" maxLength={10} value={closeDate} onChange={(e) => setCloseDate(e.target.value)} />
            <Button type="button" variant="ghost" busy={busy}
              onClick={() => {
                const amt = parseAmount(closeAmount);
                const on = parseDateTR(closeDate);
                if (!amt || !on) return setMsg({ text: "Kapama tutarını ve tarihini kontrol et.", tone: "error" });
                if (window.confirm(`${editing.name} kapatılsın mı?\n\n${money(amt, accCur)} tek ödeme olarak düşer, sonraki taksitler silinir.`)) {
                  run(() => closeLoan(createClient(), editing.id, on, amt, form.accountId), "");
                }
              }}>
              Krediyi kapat
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
