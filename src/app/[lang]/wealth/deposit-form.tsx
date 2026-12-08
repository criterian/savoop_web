"use client";

import {
  addDeposit, depositFormFrom, depositInterest, emptyDepositForm, entryErrorMessage, parseAmount, parseDateTR, parsePercent,
  updateDeposit, validateDeposit, type AccountRow, type DepositForm as Form, type DepositRow, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, DateField, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";
import { useI18n } from "@/i18n/client";

export function DepositForm({ budgetId, today, accounts, editing }: { budgetId: string; today: string; accounts: AccountRow[]; editing?: DepositRow | null }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? depositFormFrom(editing) : emptyDepositForm(today)));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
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
        setMsg({ text: t("common.added", { name: v.value.name }), tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id="vadeli" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("wealth.deposits.addTitle")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("wealth.deposits.nameOptional")} placeholder={t("wealth.deposits.namePlaceholder")} {...bind("name")} />
        {editing ? null : (
          <CurrencySelect name="dep-currency" value={form.currency} hint={t("wealth.deposits.currencyHint")}
            onChange={(currency) => setForm((f) => ({ ...f, currency, fromAccountId: accounts.find((a) => a.id === f.fromAccountId)?.currency === currency ? f.fromAccountId : null }))} />
        )}
        {editing ? null : <Field label={t("wealth.deposits.amount", { unit: fmt.currencySymbol(form.currency) })} placeholder={t("rates.alert.example", { value: fmt.number(100000) })} inputMode="decimal" {...bind("amount")} />}
        <Field label={t("wealth.deposits.rate")} placeholder={t("rates.alert.example", { value: fmt.number(45) })} inputMode="decimal" maxLength={6} {...bind("rate")} />
        <Field label={t("wealth.deposits.withholdingLabel")} placeholder={t("rates.alert.example", { value: fmt.number(15) })} inputMode="decimal" maxLength={5} hint={t("wealth.deposits.withholdingHint")} {...bind("withholding")} />
        <DateField label={t("filters.from")} {...bind("start")} />
        <DateField label={t("wealth.deposits.endDate")} {...bind("end")} />
        {editing ? null : (
          <SearchSelect
            name="dep-from" label={t("wealth.deposits.from")} value={form.fromAccountId ?? ""} searchPlaceholder={t("wealth.deposits.searchAccount")}
            options={[{ value: "", label: t("wealth.deposits.alreadyIn") },
              ...accounts.filter((ac) => ac.currency === form.currency).map((ac) => ({ value: ac.id, label: t("wealth.deposits.transferFrom", { account: ac.name }) }))]}
            onChange={(v) => setForm((f) => ({ ...f, fromAccountId: v || null }))}
          />
        )}
      </div>
      {preview != null ? <p className="text-sm text-muted">{t.rich("wealth.deposits.preview", { amount: <span key="a" className="font-semibold text-primary">{fmt.money(preview, form.currency)}</span> })}</p> : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href="/wealth" scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </form>
  );
}
