"use client";

import {
  addLoan, closeLoan, deleteLoan, emptyLoanForm, entryErrorMessage, formatDateTR, formSchedule, impliedMonthlyRate, loanFormFrom, loanKindKey,
  loanPayment, loanPlanKey, loanSummary, parseAmount, parseDateTR, parsePercent, scheduleDates, scheduleInputs, updateLoan, validateLoan,
  type AccountRow, type LoanForm as Form, type LoanKind, type LoanPlan, type LoanRow, type FieldErrors,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, CurrencySelect, DateField, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";
import { useI18n } from "@/i18n/client";

export function LoanForm({ budgetId, today, accounts, editing }: { budgetId: string; today: string; accounts: AccountRow[]; editing?: LoanRow | null }) {
  const router = useRouter();
  const { t, f: fmt } = useI18n();
  const pct = (r: number) => fmt.percent(r, 2);
  const [form, setForm] = useState<Form>(() => (editing ? loanFormFrom(editing) : emptyLoanForm(today)));
  const [errors, setErrors] = useState<FieldErrors<keyof Form>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const summary = editing ? loanSummary(editing) : null;
  const [closeAmount, setCloseAmount] = useState(summary ? String(Math.round(summary.remainingPrincipal)) : "");
  const [closeDate, setCloseDate] = useState(formatDateTR(today));
  const [showTable, setShowTable] = useState(false);
  const bind = (k: "name" | "lender" | "principal" | "payment" | "rate" | "term" | "firstDue" | "stepRate" | "stepEvery") => ({
    name: `loan-${k}`, value: form[k] ?? "", error: errors[k],
    // vade değişirse elle düzeltilmiş taksitler geçersiz olur
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value, ...(k === "term" ? { customAmounts: null } : {}) })),
  });
  const plan = form.plan ?? "annuity";
  const defaultId = accounts.find((a) => a.is_default)?.id ?? "";
  // Taksit TL hesaptan ya da kredinin para birimindeki hesaptan ödenir
  const payable = accounts.filter((a) => a.currency === "TRY" || a.currency === form.currency);
  const cur = fmt.currencySymbol(form.currency);
  const sch = formSchedule(form);
  const firstDueIso = parseDateTR(form.firstDue);
  const dates = sch && firstDueIso ? scheduleDates(firstDueIso, sch.rows.length) : [];
  const setAmount = (i: number, v: string) =>
    setForm((f) => {
      const base = f.customAmounts ?? (sch ? scheduleInputs(sch.rows) : []);
      return { ...f, customAmounts: base.map((x, j) => (j === i ? v : x)) };
    });
  const accCur = accounts.find((a) => a.id === (form.accountId ?? defaultId))?.currency ?? "TRY";

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/loans");
      else {
        setForm(emptyLoanForm(today));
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
    const r = validateLoan(form, t("loans.defaultName", { kind: t(loanKindKey[form.kind]) }));
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => (editing ? updateLoan(createClient(), editing.id, r.value, (editing.plan_type ?? "annuity") !== "annuity") : addLoan(createClient(), budgetId, r.value)), t("common.added", { name: r.value.name }));
  }

  const P = parseAmount(form.principal);
  const N = Number(form.term);
  const A = parseAmount(form.payment);
  const R = parsePercent(form.rate);
  const planned = plan !== "annuity" || !!form.customAmounts;
  let preview: string | null = null;
  if (planned) {
    if (sch?.rows.length) {
      const total = sch.rows.reduce((a, x) => a + x.amount, 0);
      preview = t("loans.previewSchedule", {
        first: fmt.money(sch.rows[0].amount, form.currency), last: fmt.money(sch.rows[sch.rows.length - 1].amount, form.currency),
        total: fmt.money(total, form.currency), interest: fmt.money(total - (P ?? 0), form.currency),
      });
    }
  } else if (P && N > 0 && N <= 480) {
    if (A) preview = t("loans.previewFromPayment", { rate: pct(impliedMonthlyRate(P, A, N)), total: fmt.money(A * N, form.currency), interest: fmt.money(A * N - P, form.currency) });
    else if (R != null && !Number.isNaN(R)) preview = t("loans.previewFromRate", { payment: fmt.money(loanPayment(P, R, N), form.currency), total: fmt.money(loanPayment(P, R, N) * N, form.currency) });
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? t("common.editTitle", { name: editing.name }) : t("loans.addTitle")}</h2>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">{t("common.type")}</legend>
        {(["consumer", "vehicle", "mortgage", "other"] as LoanKind[]).map((k) => (
          <label key={k} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.kind === k ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
            <input type="radio" name="loan-kind" value={k} checked={form.kind === k} className="sr-only" onChange={() => setForm((f) => ({ ...f, kind: k }))} />
            {t(loanKindKey[k])}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">{t("loans.plan.label")}</legend>
        <div className="flex flex-wrap gap-2">
          {(["annuity", "equal_principal", "step"] as Exclude<LoanPlan, "custom">[]).map((k) => (
            <label key={k} className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${plan === k ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
              <input type="radio" name="loan-plan" value={k} checked={plan === k} className="sr-only" onChange={() => setForm((f) => ({ ...f, plan: k, customAmounts: null }))} />
              {t(loanPlanKey[k])}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">{t(plan === "step" ? "loans.planHint.step" : plan === "equal_principal" ? "loans.planHint.equalPrincipal" : "loans.planHint.annuity")}</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("loans.nameOptional")} placeholder={t("form.example", { value: t("loans.defaultName", { kind: t(loanKindKey[form.kind]) }) })} {...bind("name")} />
        <Field label={t("loans.lender")} placeholder={t("loans.lenderPlaceholder")} {...bind("lender")} />
        {editing ? null : (
          <CurrencySelect name="loan-currency" value={form.currency} hint={t("loans.currencyHint")}
            onChange={(currency) => setForm((f) => ({ ...f, currency, accountId: accounts.find((a) => a.id === f.accountId && (a.currency === "TRY" || a.currency === currency)) ? f.accountId : null }))} />
        )}
        <Field label={t("loans.principal", { unit: cur })} placeholder={t("form.example", { value: fmt.number(100000) })} inputMode="decimal" {...bind("principal")} />
        <Field label={t("loans.term")} placeholder={t("form.example", { value: fmt.number(36) })} inputMode="numeric" maxLength={3} {...bind("term")} />
        {plan === "annuity" ? (
          <Field label={t("loans.payment", { unit: cur })} placeholder={t("loans.paymentPlaceholder")} inputMode="decimal" hint={t("loans.paymentHint")} {...bind("payment")} />
        ) : null}
        {plan === "step" ? (
          <>
            <Field label={t("loans.stepRate")} placeholder={t("form.example", { value: fmt.number(10) })} inputMode="text" maxLength={6} hint={t("loans.stepRateHint")} {...bind("stepRate")} />
            <Field label={t("loans.stepEvery")} placeholder={t("form.example", { value: fmt.number(12) })} inputMode="numeric" maxLength={3} {...bind("stepEvery")} />
          </>
        ) : null}
        <Field label={t("loans.monthlyRate")} placeholder={t("form.example", { value: fmt.decimal(3.99) })} inputMode="decimal" maxLength={6} {...bind("rate")} />
        <DateField label={t("loans.firstDue")} disabled={!!editing}
          hint={editing ? t("loans.firstDueLocked") : t("loans.firstDueHint")} {...bind("firstDue")} />
        <SearchSelect
          name="loan-account" label={t("loans.fromAccount")} value={form.accountId ?? defaultId} searchPlaceholder={t("transfer.searchAccount")}
          options={payable.length
            ? payable.map((a) => ({ value: a.id, label: a.name, hint: `${a.currency}${a.is_default ? ` · ${t("accounts.default")}` : ""}` }))
            : [{ value: "", label: t("accounts.bankOrCash") }]}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
      </div>
      {preview ? <p className="text-sm text-muted">{preview}</p> : null}
      {sch?.rows.length ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" aria-expanded={showTable} className="text-sm font-semibold text-primary hover:underline" onClick={() => setShowTable((v) => !v)}>
              {showTable ? t("loans.schedule.hide") : t("loans.schedule.show", { count: sch.rows.length })}
            </button>
            {form.customAmounts ? (
              <button type="button" className="text-sm font-semibold text-muted hover:underline" onClick={() => setForm((f) => ({ ...f, customAmounts: null }))}>
                {t("loans.schedule.reset")}
              </button>
            ) : null}
          </div>
          {form.customAmounts ? <p className="text-xs text-muted">{t("loans.schedule.edited")}</p> : showTable ? <p className="text-xs text-muted">{t("loans.schedule.hint")}</p> : null}
          {errors.customAmounts ? <Notice tone="error">{t.msg(errors.customAmounts)}</Notice> : null}
          {showTable ? (
            <div className="max-h-96 overflow-auto rounded-xl border border-line">
              <table className="w-full text-sm tabular-nums">
                <thead className="sticky top-0 bg-surface-alt text-xs text-muted">
                  <tr>
                    <th scope="col" className="px-2 py-2 text-start font-semibold">{t("loans.schedule.seq")}</th>
                    <th scope="col" className="px-2 py-2 text-start font-semibold">{t("loans.schedule.date")}</th>
                    <th scope="col" className="px-2 py-2 text-end font-semibold">{t("loans.schedule.amount")}</th>
                    <th scope="col" className="px-2 py-2 text-end font-semibold">{t("loans.schedule.principal")}</th>
                    <th scope="col" className="px-2 py-2 text-end font-semibold">{t("loans.schedule.interest")}</th>
                    <th scope="col" className="px-2 py-2 text-end font-semibold">{t("loans.schedule.balance")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sch.rows.map((r, i) => (
                    <tr key={r.seq}>
                      <td className="px-2 py-1 text-muted">{r.seq}</td>
                      <td className="px-2 py-1">{dates[i] ? fmt.shortDate(dates[i]) : ""}</td>
                      <td className="px-2 py-1 text-end">
                        <input aria-label={`${t("loans.schedule.amount")} ${r.seq}`} inputMode="decimal" name={`loan-row-${r.seq}`}
                          value={form.customAmounts?.[i] ?? scheduleInputs([r])[0]} onChange={(e) => setAmount(i, e.target.value)}
                          className="min-h-9 w-28 rounded-lg border border-line bg-surface px-2 text-end outline-none focus:ring-2 focus:ring-primary" />
                      </td>
                      <td className="px-2 py-1 text-end">{fmt.money(r.principal, form.currency)}</td>
                      <td className="px-2 py-1 text-end text-muted">{fmt.money(r.interest, form.currency)}</td>
                      <td className={`px-2 py-1 text-end ${r.balance < 0 ? "text-accent-text" : ""}`}>{fmt.money(r.balance, form.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>{t("common.save")}</Button>
        <Link href="/loans" scroll={false} className="text-sm font-semibold text-primary">{t("common.cancel")}</Link>
        {editing ? (
          <button type="button" disabled={busy} className="ms-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(`${t("deleteButton.confirm", { name: editing.name })}\n\n${t("loans.deleteWarning")}`) && run(() => deleteLoan(createClient(), editing.id), "")}>
            {t("loans.delete")}
          </button>
        ) : null}
      </div>
      {editing && !editing.closed_on && summary ? (
        <div className="flex flex-col gap-3 border-t border-line pt-4">
          <h3 className="text-sm font-semibold">{t("loans.earlyClose")}</h3>
          <p className="text-xs text-muted">{t("loans.earlyCloseHint", { amount: fmt.money(summary.remainingPrincipal, form.currency) })}</p>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t("loans.closeAmount", { unit: fmt.currencySymbol(accCur) })} name="close-amount" inputMode="decimal" value={closeAmount} onChange={(e) => setCloseAmount(e.target.value)} />
            <DateField label={t("loans.closeDate")} name="close-date" value={closeDate} onChange={(e) => setCloseDate(e.target.value)} />
            <Button type="button" variant="ghost" busy={busy}
              onClick={() => {
                const amt = parseAmount(closeAmount);
                const on = parseDateTR(closeDate);
                if (!amt || !on) return setMsg({ text: t("loans.closeCheck"), tone: "error" });
                if (window.confirm(`${t("loans.closeConfirm", { name: editing.name })}\n\n${t("loans.closeWarning", { amount: fmt.money(amt, accCur) })}`)) {
                  run(() => closeLoan(createClient(), editing.id, on, amt, form.accountId), "");
                }
              }}>
              {t("loans.close")}
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}
