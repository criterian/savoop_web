"use client";

import {
  cardPaymentOptions, emptyUnifiedTransfer, entryErrorMessage, executeTransfer, isBankTarget, needsCounterAmount, parseAmount, suggestAmount, targetKey, transferDetail, transferSources,
  transferTargetGroupKey, validateUnifiedTransfer, type FieldErrors, type I18n, type StatementRow, type TransferTarget, type TransferTargetKind,
  type UnifiedTransferForm as Form,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { PaymentOptions } from "@/components/payment-options";
import { SearchSelect } from "@/components/search-select";
import { createClient } from "@/lib/supabase/client";
import { useAutoTime } from "@/lib/use-auto-time";
import { useI18n } from "@/i18n/client";

const kinds: TransferTargetKind[] = ["account", "card", "loan", "debt"];

/** Seçenek açıklaması (adın altında) */
function optionHint(x: TransferTarget, i18n: Pick<I18n, "t" | "f">) {
  const { t, f } = i18n;
  const amount = f.money(x.amount ?? 0, x.currency);
  if (x.kind === "account") return `${transferDetail(x, i18n)} · ${amount}`;
  if (x.kind === "card") return `${transferDetail(x, i18n)}${x.due_date ? ` · ${t("transfer.dueOn", { date: f.shortDate(x.due_date) })}` : ""}`;
  if (x.kind === "loan") return `${t("transfer.installmentAmount", { amount })}${x.due_date ? ` · ${f.shortDate(x.due_date)}` : ""}`;
  return t("transfer.remainingAmount", { amount });
}

/** Tek formda: hesaba transfer, kart borcu, kredi taksiti ya da kişiye borç ödemesi */
export function TransferPanel({ targets, statements, today, initialTarget, title }: {
  targets: TransferTarget[]; statements: StatementRow[]; today: string; initialTarget?: string | null; title?: string;
}) {
  const router = useRouter();
  const i18n = useI18n();
  const { t, f } = i18n;
  const sources = transferSources(targets);
  const initial = (time = ""): Form => {
    const from = sources.find(isBankTarget)?.id ?? sources[0]?.id ?? null;
    const target = initialTarget && targets.some((x) => targetKey(x) === initialTarget) ? initialTarget : null;
    const fromCur = sources.find((a) => a.id === from)?.currency;
    return { ...emptyUnifiedTransfer(today, from, target, time), amount: suggestAmount(targets.find((x) => targetKey(x) === target), fromCur, statements) };
  };
  const [form, setForm] = useState<Form>(() => initial());
  const freshTime = useAutoTime(true, (next) => setForm((p) => ({ ...p, time: next(p.time) })));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const target = targets.find((x) => targetKey(x) === form.target);
  const from = sources.find((s) => s.id === form.fromId);
  const counter = needsCounterAmount(from, target);
  const payOptions = target?.kind === "card" && from?.currency === target.currency ? cardPaymentOptions(statements, target.id) : [];
  const unit = (c?: string) => f.currencySymbol(c || "TRY");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateUnifiedTransfer(form, targets);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      const done = await executeTransfer(createClient(), r.value);
      setForm({ ...initial(freshTime()), fromId: form.fromId });
      setMsg({ text: t.msg(done), tone: "info" });
      router.refresh();
    } catch (err) {
      setMsg({ text: t.msg(entryErrorMessage(err)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (!sources.length) {
    return <Notice>{t("transfer.needAccount")}</Notice>;
  }

  return (
    <form id="transfer" onSubmit={submit} noValidate className="flex scroll-mt-6 flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{title ?? t("nav.transfer")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <SearchSelect
          name="tr-from" label={t("transfer.from")} value={form.fromId ?? ""} error={errors.fromId} searchPlaceholder={t("transfer.searchAccount")}
          options={sources.map((a) => ({ value: a.id, label: a.name, hint: optionHint(a, i18n) }))}
          onChange={(v) => setForm((p) => ({ ...p, fromId: v || null }))}
        />
        <SearchSelect
          name="tr-target" label={t("transfer.to")} value={form.target ?? ""} error={errors.target} searchPlaceholder={t("transfer.searchTarget")}
          options={kinds.flatMap((k) => targets
            .filter((x) => x.kind === k && !(k === "account" && x.id === form.fromId))
            .map((x) => ({ value: targetKey(x), label: x.name, hint: optionHint(x, i18n), group: t(transferTargetGroupKey[k]) })))}
          hint={!targets.some((x) => !(x.kind === "account" && x.id === form.fromId)) ? t("transfer.noTargets") : undefined}
          onChange={(v) => {
            const key = v || null;
            setForm((p) => ({ ...p, target: key, amount: suggestAmount(targets.find((x) => targetKey(x) === key), from?.currency, statements) || (key?.startsWith("account:") ? p.amount : "") }));
          }}
        />
        {payOptions.length ? (
          <div className="sm:col-span-2"><PaymentOptions options={payOptions} value={parseAmount(form.amount)} onPick={(amount) => setForm((p) => ({ ...p, amount }))} /></div>
        ) : null}
        <Field label={t("form.amountIn", { unit: unit(from?.currency) })} name="tr-amount" placeholder={target?.kind === "loan" ? (from && from.currency !== target.currency ? t("transfer.loanAmountConverted") : t("transfer.loanAmountDefault")) : t("form.example", { value: f.number(2000) })} inputMode="decimal"
          value={form.amount} error={errors.amount} onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
          hint={target?.kind === "card" ? t("transfer.cardHint") : target?.kind === "loan" ? t("transfer.loanHint") : undefined} />
        {counter ? (
          <Field label={t("transfer.counterLabel", { name: target!.name, unit: unit(target!.currency) })} name="tr-counter" placeholder={t("transfer.counterPlaceholder")} inputMode="decimal"
            value={form.counterAmount} error={errors.counterAmount} onChange={(e) => setForm((p) => ({ ...p, counterAmount: e.target.value }))}
            hint={t("transfer.counterHint")} />
        ) : null}
        <DateField label={t("form.date")} name="tr-date" value={form.date} error={errors.date}
          onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))} />
        <TimeField label={t("form.timeOptional")} name="tr-time" value={form.time} error={errors.time}
          onChange={(e) => setForm((p) => ({ ...p, time: e.target.value }))} />
        {target?.kind === "account" ? (
          <Field label={t("form.noteOptional")} name="tr-note" placeholder={t("transfer.notePlaceholder")} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
        ) : null}
      </div>
      {from && target ? (
        <p className="text-sm text-muted">
          <span className="font-semibold text-ink">{from.name}</span> → <span className="font-semibold text-ink">{target.name}</span>
           ({t(`transfer.kindNote.${target.kind}`)})
        </p>
      ) : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Button type="submit" busy={busy}>{target && target.kind !== "account" ? t("transfer.pay") : t("transfer.move")}</Button>
      </div>
    </form>
  );
}
