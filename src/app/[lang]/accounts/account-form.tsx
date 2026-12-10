"use client";

import {
  accountFormFrom, accountKindKey, addAccount, deleteAccount, emptyAccountForm, entryErrorMessage, updateAccount,
  setAccountBank, validateAccount, type AccountForm as Form, type AccountRow, type Bank, type LiquidKind, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { BankSelect } from "@/components/bank-select";
import { Button, CurrencySelect, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

export function AccountForm({ budgetId, editing, banks = [] }: { budgetId: string; editing?: AccountRow | null; banks?: Bank[] }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? accountFormFrom(editing) : emptyAccountForm("bank")));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [bankCode, setBankCode] = useState(editing?.bank_code ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "name" | "balance" | "overdraftLimit" | "overdraftRate" | "overdraftDueDay" | "iban" | "ibanHolder") => ({
    name: `acc-${k}`,
    value: form[k] ?? "",
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });
  const bank = form.kind === "bank";
  const cur = fmt.currencySymbol(form.currency);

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
        if (editing.kind === "bank" && bankCode !== (editing.bank_code ?? "")) await setAccountBank(createClient(), editing.id, bankCode || null);
        router.push("/accounts");
      } else {
        const id = await addAccount(createClient(), budgetId, r.value);
        if (r.value.kind === "bank" && bankCode) await setAccountBank(createClient(), id, bankCode);
        setForm(emptyAccountForm(form.kind));
        setBankCode("");
        setMsg({ text: t("common.added", { name: r.value.name }), tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing) return;
    if (!window.confirm(`${t("deleteButton.confirm", { name: editing.name })}\n\n${t("accounts.deleteWarning")}`)) return;
    setBusy(true);
    try {
      await deleteAccount(createClient(), editing.id);
      router.push("/accounts");
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
      setBusy(false);
    }
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("accounts.addTitle")}</h2>
      {editing ? null : (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{t("common.type")}</legend>
          {(["bank", "cash"] as LiquidKind[]).map((k) => (
            <label key={k} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.kind === k ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
              <input type="radio" name="acc-kind" value={k} checked={form.kind === k} className="sr-only" onChange={() => setForm((f) => ({ ...f, kind: k }))} />
              {t(accountKindKey[k])}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.name")} placeholder={bank ? t("accounts.bankPlaceholder") : t("accounts.cashPlaceholder")} {...bind("name")} />
        <CurrencySelect name="acc-currency" value={form.currency} onChange={(currency) => setForm((f) => ({ ...f, currency }))}
          hint={editing ? t("accounts.currencyLocked") : t("accounts.currencyHint")} />
        <Field label={t("accounts.balanceLabel", { unit: cur })} placeholder={t("form.example", { value: fmt.number(12500) })} inputMode="decimal" {...bind("balance")}
          hint={bank ? t("accounts.balanceHintBank") : t("accounts.balanceHintCash")} />
        {bank ? (
          <>
            <BankSelect name="acc-bank" banks={banks} value={bankCode} onChange={setBankCode} accountName={form.name} iban={form.iban} />
            <Field label={t("accounts.overdraftLimit", { unit: cur })} placeholder={t("accounts.overdraftLimitPlaceholder")} inputMode="decimal" {...bind("overdraftLimit")} />
            <Field label={t("accounts.overdraftRate")} placeholder={t("form.example", { value: fmt.decimal(4.25) })} inputMode="decimal" maxLength={6} {...bind("overdraftRate")} />
            <Field label={t("accounts.overdraftDueDay")} hint={t("accounts.overdraftDueDayHint")} placeholder={t("form.example", { value: fmt.number(5) })}
              inputMode="numeric" maxLength={2} {...bind("overdraftDueDay")} />
            <Field label={t("accounts.iban")} placeholder="TR00 0000 0000 0000 0000 0000 00" autoComplete="off" spellCheck={false} maxLength={42}
              dir="ltr" {...bind("iban")} />
            <Field label={t("accounts.ibanHolder")} hint={t("accounts.ibanHolderHint")} autoComplete="name" maxLength={120} {...bind("ibanHolder")} />
          </>
        ) : null}
      </div>
      {editing ? <Notice>{t("accounts.balanceReset")}</Notice> : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href="/accounts" scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
        {editing ? (
          <button type="button" onClick={remove} disabled={busy} className="ms-auto text-sm font-semibold text-accent-text hover:underline">{t("accounts.delete")}</button>
        ) : null}
      </div>
    </form>
  );
}
