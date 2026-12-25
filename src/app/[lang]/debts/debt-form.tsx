"use client";

import {
  addDebt, debtDirectionKey, debtFormFrom, deleteDebt, emptyDebtForm, entryErrorMessage, updateDebt, validateDebt,
  type AccountRow, type DebtDirection, type DebtForm as Form, type DebtRow, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, DateField, Field, Notice, TimeField } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useAutoTime } from "@/lib/use-auto-time";
import { SearchSelect } from "@/components/search-select";
import { useI18n } from "@/i18n/client";

export function DebtForm({ budgetId, today, accounts, editing }: { budgetId: string; today: string; accounts: AccountRow[]; editing?: DebtRow | null }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? debtFormFrom(editing) : emptyDebtForm(today)));
  const freshTime = useAutoTime(!editing, (next) => setForm((f) => ({ ...f, issuedTime: next(f.issuedTime) })));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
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
        setForm(emptyDebtForm(today, form.direction, freshTime()));
        setMsg({ text: done, tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateDebt(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => (editing ? updateDebt(createClient(), editing.id, r.value) : addDebt(createClient(), budgetId, r.value)), t("common.added", { name: r.value.person }));
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.person }) : t("debts.addTitle")}</h2>
      {editing ? null : (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">{t("debts.whatHappened")}</legend>
          {(["lent", "borrowed"] as DebtDirection[]).map((d) => (
            <label key={d} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.direction === d ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
              <input type="radio" name="debt-direction" value={d} checked={form.direction === d} className="sr-only" onChange={() => setForm((f) => ({ ...f, direction: d }))} />
              {t(debtDirectionKey[d])}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("debts.person")} placeholder={t("debts.personPlaceholder")} {...bind("person")} />
        <CurrencySelect name="debt-currency" value={form.currency} disabled={!!editing && editing.paid > 0}
          hint={editing && editing.paid > 0 ? t("debts.currencyLocked") : t("debts.currencyHint")}
          onChange={(currency) => setForm((f) => ({ ...f, currency, accountId: accounts.find((a) => a.id === f.accountId)?.currency === currency ? f.accountId : null }))} />
        <Field label={t("form.amountIn", { unit: fmt.currencySymbol(form.currency) })} placeholder={t("form.example", { value: fmt.number(5000) })} inputMode="decimal" {...bind("amount")} />
        <DateField label={t("form.date")} {...bind("issuedOn")} />
        <TimeField label={t("form.timeOptional")} {...bind("issuedTime")} />
        <DateField label={t("debts.dueOptional")}
          hint={lent ? t("debts.dueHintLent") : t("debts.dueHintBorrowed")} {...bind("dueDate")} />
        <SearchSelect
          name="debt-account" label={lent ? t("debts.fromAccount") : t("debts.toAccount")} value={form.accountId ?? ""} searchPlaceholder={t("transfer.searchAccount")}
          options={[{ value: "", label: t("debts.noAccount") }, ...accounts.filter((a) => a.currency === form.currency).map((a) => ({ value: a.id, label: a.name }))]}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
        <Field label={t("form.noteOptional")} {...bind("note")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        {editing ? <Link href="/debts" className="text-sm font-semibold text-primary">{t("common.cancel")}</Link> : null}
        {editing ? (
          <button type="button" disabled={busy} className="ms-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(`${t("debts.deleteConfirm", { name: editing.person })}\n\n${t("debts.deleteWarning")}`) && run(() => deleteDebt(createClient(), editing.id), "")}>
            {t("common.delete")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
