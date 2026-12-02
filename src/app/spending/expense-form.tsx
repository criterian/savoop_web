"use client";

import {
  accountChoices, addExpense, emptyExpenseForm, entryErrorMessage, expenseFormFrom, updateExpense, validateExpense,
  type AccountRow, type CardSummary, type CategoryOption, type ExpenseForm as Form, type TransactionRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

const selectCls = (err?: string) =>
  `min-h-12 rounded-xl border bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary ${err ? "border-accent" : "border-line"}`;

export function ExpenseForm({
  budgetId, today, cards, accounts, categories, editing,
}: { budgetId: string; today: string; cards: CardSummary[]; accounts: AccountRow[]; categories: CategoryOption[]; editing?: TransactionRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? expenseFormFrom(editing, accounts.find((a) => a.is_default)?.id) : emptyExpenseForm(today)));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  // Seçili hesabın para birimi (null: varsayılan TL hesap)
  const cur = accounts.find((x) => x.id === form.accountId)?.currency ?? "TRY";
  const bind = (k: "amount" | "occurredOn" | "occurredTime" | "description") => ({
    name: `exp-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateExpense(form);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await updateExpense(createClient(), editing.id, r.value);
        router.push("/spending");
      } else {
        await addExpense(createClient(), budgetId, r.value);
        // Hesap ve kategori seçimi bir sonraki giriş için kalsın
        setForm((f) => ({ ...emptyExpenseForm(today), kind: f.kind, accountId: f.accountId, categoryId: f.categoryId, occurredOn: f.occurredOn }));
        setMsg({ text: "Kaydedildi.", tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{editing ? (form.kind === "refund" ? "İadeyi düzenle" : "Harcamayı düzenle") : form.kind === "refund" ? "İade ekle" : "Harcama ekle"}</h2>
        <div className="flex gap-2" role="radiogroup" aria-label="Tür">
          {([["expense", "Harcama"], ["refund", "İade"]] as const).map(([v, l]) => (
            <label key={v} className={`flex min-h-9 cursor-pointer items-center rounded-full border px-3 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.kind === v ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
              <input type="radio" name="exp-kind" value={v} checked={form.kind === v} className="sr-only" onChange={() => setForm((f) => ({ ...f, kind: v }))} />
              {l}
            </label>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Tutar (${cur === "TRY" ? "₺" : cur})`} placeholder="ör. 450" inputMode="decimal" {...bind("amount")}
          hint={cur !== "TRY" ? `${cur} hesabından: kategori toplamına TCMB kuruyla TL olarak eklenir.` : undefined} />
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Kategori</span>
          <select name="exp-category" value={form.categoryId ?? ""} aria-invalid={errors.categoryId ? true : undefined} className={selectCls(errors.categoryId)}
            onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value || null }))}>
            <option value="">Kategori seç</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {errors.categoryId ? <span className="text-xs text-accent-text">{errors.categoryId}</span> : null}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">{form.kind === "refund" ? "Hangi hesaba?" : "Nereden ödendi?"}</span>
          <select name="exp-account" value={form.accountId ?? ""} className={selectCls()}
            onChange={(e) => setForm((f) => ({ ...f, accountId: e.target.value || null }))}>
            {accountChoices(accounts, cards).map((o) => <option key={o.value ?? "default"} value={o.value ?? ""}>{o.label}</option>)}
          </select>
          {cards.some((c) => c.id === form.accountId) ? <span className="text-xs text-muted">Kart harcaması ekstreye eklenir; ödemesi son ödeme gününde düşer.</span> : null}
        </label>
        <Field label="Tarih" placeholder="GG.AA.YYYY" inputMode="numeric" maxLength={10} {...bind("occurredOn")} />
        <Field label="Saat (isteğe bağlı)" placeholder="SS:DD" inputMode="numeric" maxLength={5} {...bind("occurredTime")} />
        <Field label="Not (isteğe bağlı)" placeholder="ör. Migros" {...bind("description")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/spending" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
      </div>
    </form>
  );
}
