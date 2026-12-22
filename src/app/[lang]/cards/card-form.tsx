"use client";

import {
  addCard, amountText, cardBalanceFormFrom, cardFormFrom, emptyCardBalanceForm, emptyCardForm, entryErrorMessage, hasCardBalance, limitOptions, limitToSave, saveCardBalance,
  setAccountBank, shareCardLimit, sharedLimitWith, updateCard, validateCard, validateCardBalance,
  type Bank, type CardBalance, type CardBalanceForm, type CardForm as Form, type CardSummary, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { BankSelect } from "@/components/bank-select";
import { Button, Field, Notice } from "@/components/form";
import { Pills } from "@/components/pills";
import { SearchSelect } from "@/components/search-select";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

export function CardForm({ budgetId, editing, balance, banks = [], cards = [] }: { budgetId: string; cards?: CardSummary[]; editing?: CardSummary | null; balance?: CardBalance | null; banks?: Bank[] }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? cardFormFrom(editing) : emptyCardForm));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [bankCode, setBankCode] = useState(editing?.bank_code ?? "");
  const [debt, setDebt] = useState<CardBalanceForm>(() => cardBalanceFormFrom(balance ?? null));
  const [debtErrors, setDebtErrors] = useState<FieldErrors<keyof CardBalanceForm>>({});
  // Limit ortaksa paylaşılan kartın kimliği; null: kendi limiti
  const [shareWith, setShareWith] = useState<string | null>(() => sharedLimitWith(cards, editing));
  const options = limitOptions(cards, banks, { id: editing?.id, name: form.name, bank_code: bankCode || null });
  const sameBank = shareWith ? [] : options.filter((o) => o.sameBank).flatMap((o) => o.names);
  const pickShared = (cardId: string | null) => {
    setShareWith(cardId);
    const limit = cardId ? options.find((o) => o.cardId === cardId)?.limit : editing?.credit_limit;
    if (!cardId || limit != null) setForm((f) => ({ ...f, creditLimit: amountText(limit) }));
  };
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
      const was = sharedLimitWith(cards, editing);
      const value = { ...r.value, creditLimit: limitToSave(options, shareWith, was, r.value.creditLimit) };
      if (editing) {
        if (shareWith !== was) await shareCardLimit(createClient(), editing.id, shareWith, value.creditLimit);
        await updateCard(createClient(), editing.id, value);
        await saveCardBalance(createClient(), editing.id, d.value);
        if (bankCode !== (editing.bank_code ?? "")) await setAccountBank(createClient(), editing.id, bankCode || null);
        router.push("/cards");
      } else {
        const id = await addCard(createClient(), budgetId, value);
        if (shareWith) await shareCardLimit(createClient(), id, shareWith, value.creditLimit);
        if (hasCardBalance(d.value)) await saveCardBalance(createClient(), id, d.value);
        if (bankCode) await setAccountBank(createClient(), id, bankCode);
        setForm(emptyCardForm);
        setShareWith(null);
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
        <Field label={t("cards.form.last4")} placeholder={t("form.example", { value: "4321" })} inputMode="numeric" maxLength={4} {...bind("last4")} />
        <Field label={t("cards.form.minRate")} placeholder={t("cards.form.minRatePlaceholder")} inputMode="decimal" maxLength={5} {...bind("minRate")} />
      </div>
      <div className="flex flex-col gap-4 border-t border-line pt-4">
        {options.length ? (
          <Pills
            legend={t("cards.form.limitMode")} name="card-limit-mode" value={shareWith ? "shared" : "own"}
            options={[{ value: "own", label: t("cards.form.limitOwn") }, { value: "shared", label: t("cards.form.limitShared") }]}
            onChange={(v) => pickShared(v === "shared" ? options[0].cardId : null)}
          />
        ) : null}
        {sameBank.length ? <p className="-mt-2 text-xs text-muted">{t("cards.form.limitSuggest", { cards: sameBank.join(", ") })}</p> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          {shareWith ? (
            <SearchSelect
              name="card-limit-with" label={t("cards.form.limitWith")} value={shareWith} onChange={pickShared}
              options={options.map((o) => ({ value: o.cardId, label: [o.names.join(", "), o.limit == null ? null : fmt.money(o.limit)].filter(Boolean).join(" · ") }))}
            />
          ) : null}
          <Field
            label={t("cards.form.limit")} placeholder={t("form.example", { value: fmt.number(80000) })} inputMode="decimal" {...bind("creditLimit")}
            hint={shareWith ? t("cards.form.limitSharedHint") : t("cards.form.limitHint")}
          />
        </div>
      </div>
      <fieldset className="flex flex-col gap-3 border-t border-line pt-4">
        <legend className="text-sm font-semibold">{t("cards.balance.title")}</legend>
        <p className="-mt-1 text-xs text-muted">{t("cards.balance.intro")} {t("cards.balance.totalNote")}</p>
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
