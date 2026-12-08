"use client";

import { effectiveMinPaymentRate, getInputLocale, inputNumber, parseLocaleNumber, updateBudgetMinRate } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AmountInput, Button, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

const pct = (r: number) => inputNumber(Math.round(r * 10000) / 100);

export function MinRateForm({ budgetId, current, countryRate }: { budgetId: string; current: number | null; countryRate: number | null }) {
  const router = useRouter();
  const { t, f } = useI18n();
  const [text, setText] = useState(current == null ? "" : pct(current));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const num = text.trim() === "" ? null : parseLocaleNumber(text, getInputLocale(), 2);
  const parsed = num == null ? null : num / 100;
  const valid = text.trim() === "" || (parsed != null && parsed >= 0 && parsed <= 1);
  const rate = effectiveMinPaymentRate(null, valid ? parsed : null, countryRate);

  async function save() {
    if (!valid) return;
    setBusy(true);
    setMsg(null);
    try {
      await updateBudgetMinRate(createClient(), budgetId, parsed);
      setMsg({ text: t("common.saved"), tone: "info" });
      router.refresh();
    } catch {
      setMsg({ text: t("common.saveFailed"), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{t("settings.minRate.title")}</h2>
      <p className="text-sm text-muted">
        {countryRate != null && `${t("settings.minRate.countryDefault", { rate: f.percent(countryRate, 2) })} `}
        {t("settings.minRate.hint")}
      </p>
      <label className="flex max-w-xs items-center gap-2 rounded-xl border border-line bg-surface-alt px-3.5 focus-within:ring-2 focus-within:ring-primary">
        <span className="text-sm font-semibold text-muted">%</span>
        <AmountInput
          aria-label={t("settings.minRate.aria")}
          aria-invalid={!valid || undefined}
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("settings.minRate.placeholder", { rate: f.percent(countryRate ?? 0.4, 2) })}
          className="min-h-12 flex-1 bg-transparent text-base font-semibold outline-none"
        />
      </label>
      <p className={`text-xs ${valid ? "text-muted" : "text-accent-text"}`}>
        {valid ? t("settings.minRate.applied", { rate: f.percent(rate, 2) }) : t("settings.minRate.invalid")}
      </p>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div>
        <Button type="button" onClick={save} busy={busy} disabled={!valid}>{t("common.save")}</Button>
      </div>
    </section>
  );
}
