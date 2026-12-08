"use client";

import {
  applyRate, deleteHolding, emptyHoldingForm, entryErrorMessage, holdingFormFrom, holdingKindKey, holdingKinds, rateName, saveHolding,
  validateHolding, type HoldingForm as Form, type HoldingKind, type HoldingRow, type MarketRate, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { Pills } from "@/components/pills";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

export function HoldingForm({ budgetId, editing, rates }: { budgetId: string; editing?: HoldingRow | null; rates: MarketRate[] }) {
  const router = useRouter();
  const i18n = useI18n();
  const { t, f: fmt } = i18n;
  const byCode = (code: string | null) => rates.find((r) => r.code === code) ?? null;
  const fresh = (kind: HoldingKind) => {
    const f = emptyHoldingForm(t, kind);
    return applyRate(f, byCode(f.priceCode), i18n);
  };
  const [form, setForm] = useState<Form>(() => (editing ? holdingFormFrom(editing) : fresh("fx")));
  const kindRates = rates.filter((r) => r.kind === form.kind);
  const rate = byCode(form.priceCode);
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const bind = (k: "name" | "unit" | "quantity" | "unitPrice" | "costTotal" | "note") => ({
    name: `hold-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/wealth");
      else {
        setForm(fresh(form.kind));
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
    const r = validateHolding(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => saveHolding(createClient(), budgetId, r.value, editing?.id), t("common.added", { name: r.value.name }));
  }

  return (
    <form id="varlik" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("wealth.holdings.addTitle")}</h2>
      <Pills<HoldingKind> legend={t("common.type")} name="hold-kind" value={form.kind}
        options={holdingKinds.map((k) => ({ value: k, label: t(holdingKindKey[k]) }))}
        onChange={(kind) => setForm((f) => (editing ? { ...f, kind } : fresh(kind)))} />
      {kindRates.length ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">{t("wealth.holdings.price")}</span>
          <select name="hold-rate" value={form.priceCode ?? ""} onChange={(e) => setForm((f) => applyRate(f, byCode(e.target.value || null), i18n))}
            className="min-h-12 rounded-xl border border-line bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary">
            {kindRates.map((r) => <option key={r.code} value={r.code}>{t("wealth.holdings.autoOption", { name: rateName(r, i18n), price: fmt.rate(r.price) })}</option>)}
            <option value="">{t("wealth.holdings.manualOption")}</option>
          </select>
          <span className="text-xs text-muted">
            {rate
              ? t("wealth.holdings.rateSource", { source: rate.source === "TCMB" ? t("wealth.holdings.sourceCbrt") : rate.source === "Piyasa" ? t("wealth.holdings.sourceMarket") : rate.source, date: fmt.shortDate(rate.rate_date) })
              : t("wealth.holdings.manualNote")}
          </span>
        </label>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.name")} placeholder={t("wealth.holdings.namePlaceholder")} {...bind("name")} />
        <Field label={t("wealth.holdings.unit")} placeholder={t("wealth.holdings.unitPlaceholder")} {...bind("unit")} />
        <Field label={t("wealth.holdings.quantity")} placeholder={t("rates.alert.example", { value: fmt.number(100) })} inputMode="decimal" decimals={6} {...bind("quantity")} />
        {rate ? null : <Field label={t("wealth.holdings.unitPrice", { unit: fmt.currencySymbol("TRY") })} placeholder={t("rates.alert.example", { value: fmt.decimal(42.35) })} inputMode="decimal" decimals={6} hint={t("wealth.holdings.unitPriceHint")} {...bind("unitPrice")} />}
        <Field label={t("wealth.holdings.cost", { unit: fmt.currencySymbol("TRY") })} placeholder={t("wealth.holdings.costPlaceholder")} inputMode="decimal" {...bind("costTotal")} />
        <Field label={t("wealth.noteOptional")} placeholder={t("wealth.holdings.notePlaceholder")} {...bind("note")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href="/wealth" scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
        {editing ? (
          <button type="button" disabled={busy} className="ms-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(t("wealth.holdings.confirmDelete", { name: editing.name })) && run(() => deleteHolding(createClient(), editing.id), "")}>
            {t("common.delete")}
          </button>
        ) : null}
      </div>
    </form>
  );
}
