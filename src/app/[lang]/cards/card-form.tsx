"use client";

import {
  addCard, cardBalanceFormFrom, cardFormFrom, emptyCardBalanceForm, emptyCardForm, entryErrorMessage, hasCardBalance, saveCardBalance,
  setAccountBank, updateCard, validateCard, validateCardBalance,
  type Bank, type CardBalance, type CardBalanceForm, type CardForm as Form, type CardSummary, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { BankSelect } from "@/components/bank-select";
import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

export function CardForm({ budgetId, editing, balance, banks = [] }: { budgetId: string; editing?: CardSummary | null; balance?: CardBalance | null; banks?: Bank[] }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? cardFormFrom(editing) : emptyCardForm));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [bankCode, setBankCode] = useState(editing?.bank_code ?? "");
  const [debt, setDebt] = useState<CardBalanceForm>(() => cardBalanceFormFrom(balance ?? null));
  const [debtErrors, setDebtErrors] = useState<FieldErrors<keyof CardBalanceForm>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: keyof Form) => ({
    name: `card-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });
  const bindDebt = (k: keyof CardBalanceForm) => ({
    name: `card-debt-${k}`,
    value: debt[k],
    onChange: (e: { target: { value: string } }) => setDebt((d) => ({ ...d, [k]: e.target.value })),
    error: debtErrors[k],
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateCard(form);
    const d = validateCardBalance(debt, balance?.last_paid ?? 0);
    setErrors(r.ok ? {} : r.errors);
    setDebtErrors(d.ok ? {} : d.errors);
    if (!r.ok || !d.ok) return;
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await updateCard(createClient(), editing.id, r.value);
        await saveCardBalance(createClient(), editing.id, d.value);
        if (bankCode !== (editing.bank_code ?? "")) await setAccountBank(createClient(), editing.id, bankCode || null);
        router.push("/cards");
      } else {
        const id = await addCard(createClient(), budgetId, r.value);
        if (hasCardBalance(d.value)) await saveCardBalance(createClient(), id, d.value);
        if (bankCode) await setAccountBank(createClient(), id, bankCode);
        setForm(emptyCardForm);
        setBankCode("");
        setDebt(emptyCardBalanceForm);
        setMsg({ text: t("common.added", { name: r.value.name }), tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("cards.addTitle")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("cards.form.name")} placeholder={t("cards.form.namePlaceholder")} {...bind("name")} />
        <BankSelect name="card-bank" banks={banks} value={bankCode} onChange={setBankCode} accountName={form.name} />
        <Field
          label={t("recurring.form.bill.day")} placeholder="1–31" inputMode="numeric" maxLength={2} {...bind("dueDay")}
          hint={t("cards.form.dueHint")}
        />
        <Field label={t("cards.form.cutDay")} placeholder={t("cards.form.cutDayPlaceholder")} inputMode="numeric" maxLength={2} {...bind("statementDay")} />
        <Field label={t("cards.form.limit")} placeholder={t("form.example", { value: fmt.number(80000) })} inputMode="decimal" {...bind("creditLimit")} />
        <Field label={t("cards.form.last4")} placeholder={t("form.example", { value: "4321" })} inputMode="numeric" maxLength={4} {...bind("last4")} />
        <Field label={t("cards.form.minRate")} placeholder={t("cards.form.minRatePlaceholder")} inputMode="decimal" maxLength={5} {...bind("minRate")} />
      </div>
      <fieldset className="flex flex-col gap-3 border-t border-line pt-4">
        <legend className="text-sm font-semibold">{t("cards.balance.title")}</legend>
        <p className="-mt-1 text-xs text-muted">{t("cards.balance.intro")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t("cards.balance.total")} inputMode="decimal" {...bindDebt("total")}
            hint={balance ? t("cards.balance.totalHint", { cut: fmt.shortDate(balance.open_statement_date) }) : t("cards.balance.totalHintNew")}
          />
          <div className="hidden sm:block" />
          <Field
            label={t("cards.balance.lastTotal")} inputMode="decimal" {...bindDebt("lastTotal")}
            hint={balance
              ? t("cards.balance.lastTotalHint", { cut: fmt.shortDate(balance.last_statement_date), due: fmt.shortDate(balance.last_due_date) })
              : t("cards.balance.lastTotalHintNew")}
          />
          <Field label={t("cards.balance.lastMin")} inputMode="decimal" {...bindDebt("lastMin")} />
        </div>
      </fieldset>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editing ? <Notice>{t("cards.form.editNotice")}</Notice> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>{editing ? t("common.save") : t("cards.form.save")}</Button>
        <Link href="/cards" scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </form>
  );
}
