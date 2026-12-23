"use client";

import {
  addRecurring, BASE_CURRENCY, emptyRecurringForm, entryErrorMessage, intervalKey, monthlyEquivalent, parseAmount, recurringAllowsCurrency, recurringFormFrom, recurringIntervals, updateRecurring, validateRecurring,
  type AccountRow, type CardSummary, type MessageKey, type RecurringForm as Form, type RecurringKind, type RecurringRow, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, DateField, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";
import { accountSearchOptions } from "@/lib/account-options";
import { useI18n } from "@/i18n/client";

// Abonelik, sabit giderin işaretli hâlidir
const types: { value: RecurringType; label: MessageKey }[] = [
  { value: "income", label: "recurring.kind.income" }, { value: "fixed_expense", label: "recurring.kind.fixed_expense" },
  { value: "subscription", label: "recurring.subscription" }, { value: "variable_expense", label: "recurring.kind.variable_expense" },
];
const typeOf = (f: Form): RecurringType => (f.kind === "fixed_expense" && f.isSubscription ? "subscription" : f.kind);
const copy: Record<RecurringType, { name: MessageKey; amount: MessageKey; day: MessageKey; hint?: MessageKey }> = {
  income: { name: "recurring.form.income.name", amount: "recurring.form.monthlyAmount", day: "recurring.form.income.day" },
  fixed_expense: { name: "recurring.form.fixed.name", amount: "recurring.form.monthlyAmount", day: "recurring.form.fixed.day" },
  subscription: { name: "recurring.form.subscription.name", amount: "recurring.form.subscription.amount", day: "recurring.form.subscription.day", hint: "recurring.form.subscription.hint" },
  variable_expense: {
    name: "recurring.form.bill.name", amount: "recurring.form.bill.amount", day: "recurring.form.bill.day",
    hint: "recurring.form.bill.hint",
  },
};

export type RecurringType = RecurringKind | "subscription";

export function RecurringForm({
  budgetId, cards, accounts, editing, initialType = "income", onlyTypes, basePath = "/recurring", title,
}: {
  budgetId: string; cards: CardSummary[]; accounts: AccountRow[]; editing?: RecurringRow | null;
  /** yeni kayıtta başlangıç türü */
  initialType?: RecurringType;
  /** gösterilecek türler (Ödemeler sayfasında yalnızca abonelik ve fatura) */
  onlyTypes?: RecurringType[];
  /** kaydedince / vazgeçince dönülecek sayfa */
  basePath?: string;
  title?: string;
}) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? recurringFormFrom(editing)
    : initialType === "subscription" ? emptyRecurringForm("fixed_expense", true) : emptyRecurringForm(initialType)));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const type = typeOf(form);
  const fx = recurringAllowsCurrency(form.kind);
  const currency = fx ? form.currency : BASE_CURRENCY;
  const unit = fmt.currencySymbol(currency);
  // Döviz hesabı yalnızca aynı dövizdeki kalemi ödeyebilir
  const accountFor = (id: string | null, cur: string) => {
    const a = accounts.find((x) => x.id === id);
    return a && a.currency !== BASE_CURRENCY && a.currency !== cur ? null : id;
  };
  const c = copy[type];
  const periodic = form.interval > 1;
  const onCard = cards.some((c) => c.id === form.accountId);
  const billOnCard = onCard && form.kind === "variable_expense";
  // Düzenlemede yalnızca sabit gider ile abonelik arasında geçilebilir
  const allowed = onlyTypes ? types.filter((x) => onlyTypes.includes(x.value)) : types;
  const typeOptions = editing ? (editing.kind === "fixed_expense" ? types.filter((x) => x.value === "fixed_expense" || x.value === "subscription") : []) : allowed;
  const bind = (k: "name" | "amount" | "dayOfMonth" | "monthsCount" | "firstDue" | "chargeDay") => ({
    name: `rec-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    // Çekim günü yalnızca karttan ödenen faturada anlamlı
    const r = validateRecurring(billOnCard ? form : { ...form, chargeDay: "" });
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await updateRecurring(createClient(), editing.id, r.value);
        router.push(basePath);
      } else {
        await addRecurring(createClient(), budgetId, r.value);
        setForm(emptyRecurringForm(form.kind, form.isSubscription));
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
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : title ?? t("common.add")}</h2>
      <fieldset hidden={!typeOptions.length} className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">{t("common.type")}</legend>
        <div className="flex flex-wrap gap-2">
          {typeOptions.map(({ value: k, label }) => (
            <label
              key={k}
              className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${
                type === k ? "border-primary bg-primary-soft text-primary-strong" : "border-line"
              }`}
            >
              <input
                type="radio" name="rec-kind" value={k} checked={type === k} className="sr-only"
                onChange={() => setForm((f) => {
                  const kind = k === "subscription" ? "fixed_expense" : k;
                  return { ...f, kind, isSubscription: k === "subscription", accountId: accountFor(f.accountId, recurringAllowsCurrency(kind) ? f.currency : BASE_CURRENCY) };
                })}
              />
              {t(label)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">{t("recurring.form.frequency")}</legend>
        <div className="flex flex-wrap gap-2">
          {recurringIntervals.map((iv) => (
            <label
              key={iv}
              className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${
                form.interval === iv ? "border-primary bg-primary-soft text-primary-strong" : "border-line"
              }`}
            >
              <input type="radio" name="rec-interval" value={iv} checked={form.interval === iv} className="sr-only"
                onChange={() => setForm((f) => ({ ...f, interval: iv }))} />
              {t(intervalKey[iv])}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.name")} placeholder={periodic ? t("recurring.form.periodicName") : t(c.name)} {...bind("name")} />
        <Field
          label={periodic ? t("recurring.form.eachTime", { unit }) : t(c.amount, { unit })} placeholder={t("form.example", { value: fmt.number(22000) })} inputMode="decimal"
          hint={periodic && parseAmount(form.amount)
            ? t("recurring.form.setAside", { amount: fmt.money(monthlyEquivalent(parseAmount(form.amount)!, form.interval), currency) })
            : c.hint ? t(c.hint) : undefined}
          {...bind("amount")}
        />
        {fx ? (
          <CurrencySelect name="rec-currency" value={form.currency} hint={currency === BASE_CURRENCY ? undefined : t("recurring.form.currencyHint")}
            onChange={(cur) => setForm((f) => ({ ...f, currency: cur, accountId: accountFor(f.accountId, cur) }))} />
        ) : null}
        {periodic ? (
          <DateField label={editing ? t("recurring.form.nextDate") : t("recurring.form.firstDate")}
            hint={t("recurring.form.dateHint")} {...bind("firstDue")} />
        ) : (
          <Field label={onCard && type === "subscription" ? t("recurring.form.chargeDay") : t(c.day)} placeholder="1–31" inputMode="numeric" maxLength={2} {...bind("dayOfMonth")} />
        )}
        <Field
          label={periodic ? t("recurring.form.howManyTimes") : t("recurring.form.howManyMonths")} placeholder={t("recurring.form.noEnd")} inputMode="numeric" maxLength={3}
          hint={type === "fixed_expense" && !periodic ? t("recurring.form.termHint") : undefined}
          {...bind("monthsCount")}
        />
        <SearchSelect
          name="rec-account" label={form.kind === "income" ? t("recurring.form.toAccount") : t("recurring.form.fromAccount")}
          value={form.kind === "income" && onCard ? "" : form.accountId ?? ""}
          options={accountSearchOptions(accounts, cards, { cards: form.kind !== "income", baseOnly: true, currency }, t)} searchPlaceholder={t("form.searchAccountOrCard")}
          hint={form.kind !== "income" && onCard ? t("recurring.form.onCardHint") : undefined}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
      </div>
      {billOnCard ? (
        <Field label={t("recurring.form.chargeDayOptional")} placeholder="1–31" inputMode="numeric" maxLength={2}
          hint={t("recurring.form.chargeDayHint")}
          {...bind("chargeDay")} />
      ) : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editing ? (
        <Notice>{t("recurring.form.editNotice")}</Notice>
      ) : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href={basePath} scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </form>
  );
}
