"use client";

import {
  addParty, emptyPartyForm, entryErrorMessage, partyFormFrom, partySideKey, partyTypeKey, partyTypes, updateParty, validateParty,
  type FieldErrors, type PartyForm as Form, type PartyRow, type PartySide,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, Field, Notice } from "@/components/form";
import { Pills } from "@/components/pills";
import { useI18n } from "@/i18n/client";
import { createClient } from "@/lib/supabase/client";

export function PartyForm({ budgetId, editing }: { budgetId: string; editing: PartyRow | null }) {
  const router = useRouter();
  const { t, f } = useI18n();
  const [form, setForm] = useState<Form>(() => (editing ? partyFormFrom(editing) : emptyPartyForm()));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const set = (patch: Partial<Form>) => setForm((p) => ({ ...p, ...patch }));
  const locked = !!editing && editing.movement_count > 0;
  const unit = f.currencySymbol(form.currency);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateParty(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setFailure(null);
    try {
      const db = createClient();
      const id = editing ? null : await addParty(db, budgetId, r.value);
      if (editing) await updateParty(db, editing, r.value);
      router.replace(id ? `/parties?cari=${id}` : "/parties", { scroll: false });
      router.refresh();
    } catch (err) {
      setFailure(t.msg(entryErrorMessage(err)));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("parties.addTitle")}</h2>
      <Pills name="party-type" legend={t("common.type")} value={form.type} onChange={(type) => set({ type })}
        options={partyTypes.map((v) => ({ value: v, label: t(partyTypeKey[v]) }))} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.name")} name="party-name" placeholder={t("parties.namePlaceholder")} value={form.name} error={errors.name} onChange={(e) => set({ name: e.target.value })} />
        <CurrencySelect name="party-currency" value={form.currency} disabled={locked} hint={locked ? t("accounts.currencyLocked") : undefined} onChange={(currency) => set({ currency })} />
        <Field label={t(editing ? "parties.openingEdit" : "parties.opening", { unit })} name="party-opening" inputMode="decimal" placeholder={t("form.example", { value: f.number(1500) })}
          hint={t("parties.openingHint")} value={form.opening} error={errors.opening} onChange={(e) => set({ opening: e.target.value })} />
      </div>
      {form.opening.trim() ? (
        <Pills name="party-side" legend={t("parties.openingRow")} value={form.side} onChange={(side) => set({ side })}
          options={(["they", "me"] as PartySide[]).map((v) => ({ value: v, label: t(partySideKey[v]) }))} />
      ) : null}
      {failure ? <Notice tone="error">{failure}</Notice> : null}
      <div className="flex items-center gap-4">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href="/parties" scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
      </div>
    </form>
  );
}
