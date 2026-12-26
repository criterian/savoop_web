"use client";

import {
  addPartyEntry, emptyPartyEntry, entryErrorMessage, movesMoney, needsAccountAmount, partyMoveHintKey, partyMoveKey, partyMoves, validatePartyEntry,
  type AccountRow, type CategoryOption, type FieldErrors, type PartyEntryForm as Form, type PartyRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { Pills } from "@/components/pills";
import { SearchSelect } from "@/components/search-select";
import { useI18n } from "@/i18n/client";
import { createClient } from "@/lib/supabase/client";
import { useAutoTime } from "@/lib/use-auto-time";

export function PartyEntryForm({ budgetId, party, today, accounts, categories, incomeCategories, closeHref }: {
  budgetId: string; party: PartyRow; today: string; accounts: AccountRow[]; categories: CategoryOption[]; incomeCategories: CategoryOption[]; closeHref: string;
}) {
  const router = useRouter();
  const { t, f } = useI18n();
  const [form, setForm] = useState<Form>(() => emptyPartyEntry(today, (accounts.find((a) => a.is_default) ?? accounts[0])?.id ?? null));
  useAutoTime(true, (next) => setForm((p) => ({ ...p, time: next(p.time) })));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => setForm((p) => ({ ...p, ...patch }));
  const account = accounts.find((a) => a.id === form.accountId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validatePartyEntry(form, party, accounts);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setFailure(null);
    try {
      await addPartyEntry(createClient(), budgetId, party.id, r.value);
      router.replace(closeHref, { scroll: false });
      router.refresh();
    } catch (err) {
      setFailure(t.msg(entryErrorMessage(err)));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <h2 className="text-sm font-semibold">{party.name} · {t("parties.entry")}</h2>
      <div className="flex flex-col gap-2">
        <Pills name="pe-move" legend={t("debts.whatHappened")} value={form.move} options={partyMoves.map((v) => ({ value: v, label: t(partyMoveKey[v]) }))}
          onChange={(move) => { setErrors({}); set({ move, categoryId: null }); }} />
        <p className="text-xs text-muted">{t(partyMoveHintKey[form.move])}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("form.amountIn", { unit: f.currencySymbol(party.currency) })} name="pe-amount" inputMode="decimal" placeholder={t("form.example", { value: f.number(1500) })}
          value={form.amount} error={errors.amount} onChange={(e) => set({ amount: e.target.value })} />
        {movesMoney(form.move) ? (
          <SearchSelect name="pe-account" label={t(form.move === "gave" ? "debts.fromAccount" : "debts.toAccount")} value={form.accountId ?? ""} error={errors.accountId}
            searchPlaceholder={t("transfer.searchAccount")} options={accounts.map((a) => ({ value: a.id, label: a.name, hint: f.money(a.balance, a.currency) }))}
            onChange={(v) => set({ accountId: v || null })} />
        ) : (
          <SearchSelect name="pe-category" label={t(form.move === "bought" ? "entry.category" : "entry.categoryOptional")} nested value={form.categoryId ?? ""} error={errors.categoryId} searchPlaceholder={t("entry.searchCategory")}
            options={(form.move === "bought" ? categories : [{ id: "", name: t("entry.uncategorized") }, ...incomeCategories]).map((c) => ({ value: c.id, label: c.name }))}
            onChange={(v) => set({ categoryId: v || null })} />
        )}
        {account && needsAccountAmount(form, party, accounts) ? (
          <Field label={t("parties.otherAmount", { name: account.name, unit: f.currencySymbol(account.currency) })} name="pe-account-amount" inputMode="decimal"
            value={form.accountAmount} error={errors.accountAmount} onChange={(e) => set({ accountAmount: e.target.value })} />
        ) : null}
        <DateField label={t("form.date")} name="pe-date" value={form.date} error={errors.date} onChange={(e) => set({ date: e.target.value })} />
        <TimeField label={t("form.timeOptional")} name="pe-time" value={form.time} error={errors.time} onChange={(e) => set({ time: e.target.value })} />
        <Field label={t("form.noteOptional")} name="pe-note" value={form.note} onChange={(e) => set({ note: e.target.value })} />
      </div>
      {failure ? <Notice tone="error">{failure}</Notice> : null}
      <div className="flex items-center gap-4">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href={closeHref} scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </form>
  );
}
