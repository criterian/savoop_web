"use client";

import {
  entryErrorMessage, needsCounterAmount, targetKey, transferDetail, transferFormOf, transferSources, txnKindKey, updateTransfer, validateUnifiedTransfer,
  type FieldErrors, type TransferRecord, type TransferTarget, type UnifiedTransferForm as Form,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { SearchSelect } from "@/components/search-select";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

/** Kayıtlı transferi ya da kart ödemesini düzenler; kart ödemesinde kart sabittir */
export function TransferEditForm({ record, targets, closeHref }: { record: TransferRecord; targets: TransferTarget[]; closeHref: string }) {
  const router = useRouter();
  const i18n = useI18n();
  const { t, f } = i18n;
  const [form, setForm] = useState<Form>(() => transferFormOf(record));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => setForm((p) => ({ ...p, ...patch }));
  const sources = transferSources(targets);
  const from = sources.find((s) => s.id === form.fromId);
  const target = targets.find((x) => targetKey(x) === form.target);
  const hint = (x: TransferTarget) => `${transferDetail(x, i18n)} · ${f.money(x.amount ?? 0, x.currency)}`;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateUnifiedTransfer(form, targets);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setFailure(null);
    try {
      await updateTransfer(createClient(), record.id, r.value);
      router.replace(closeHref, { scroll: false });
      router.refresh();
    } catch (err) {
      setFailure(t.msg(entryErrorMessage(err)));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <h2 className="text-sm font-semibold">{t("common.editTitle", { name: t(txnKindKey[record.kind]) })}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <SearchSelect
          name="te-from" label={t("transfer.from")} value={form.fromId ?? ""} error={errors.fromId} searchPlaceholder={t("transfer.searchAccount")}
          options={sources.map((a) => ({ value: a.id, label: a.name, hint: hint(a) }))} onChange={(v) => set({ fromId: v || null })}
        />
        {record.kind === "transfer" ? (
          <SearchSelect
            name="te-target" label={t("transfer.to")} value={form.target ?? ""} error={errors.target} searchPlaceholder={t("transfer.searchAccount")}
            options={sources.filter((a) => a.id !== form.fromId).map((a) => ({ value: targetKey(a), label: a.name, hint: hint(a) }))}
            onChange={(v) => set({ target: v || null })}
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{t("transfer.to")}</span>
            <span className="flex min-h-12 items-center text-sm">{target?.name}</span>
          </div>
        )}
        <Field label={t("form.amountIn", { unit: f.currencySymbol(from?.currency || "TRY") })} name="te-amount" inputMode="decimal"
          placeholder={t("form.example", { value: f.number(2000) })} value={form.amount} error={errors.amount} onChange={(e) => set({ amount: e.target.value })} />
        {needsCounterAmount(from, target) ? (
          <Field label={t("transfer.counterLabel", { name: target!.name, unit: f.currencySymbol(target!.currency) })} name="te-counter" inputMode="decimal"
            placeholder={t("transfer.counterPlaceholder")} value={form.counterAmount} error={errors.counterAmount} hint={t("transfer.counterHint")}
            onChange={(e) => set({ counterAmount: e.target.value })} />
        ) : null}
        <DateField label={t("form.date")} name="te-date" value={form.date} error={errors.date} onChange={(e) => set({ date: e.target.value })} />
        <TimeField label={t("form.timeOptional")} name="te-time" value={form.time} error={errors.time} onChange={(e) => set({ time: e.target.value })} />
        {record.kind === "transfer" ? (
          <Field label={t("form.noteOptional")} name="te-note" placeholder={t("transfer.notePlaceholder")} value={form.description} onChange={(e) => set({ description: e.target.value })} />
        ) : null}
      </div>
      {failure ? <Notice tone="error">{failure}</Notice> : null}
      <div className="flex items-center gap-4">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href={closeHref} scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </form>
  );
}
