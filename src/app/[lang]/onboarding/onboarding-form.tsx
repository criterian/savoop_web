"use client";

import { createBudget } from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

export function OnboardingForm() {
  const router = useRouter();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  // Yanlış hesapla girildiyse (ör. Apple'da e-posta gizlendiyse) bütçe kurmadan yalnızca bu tarayıcıdan çıkılır
  async function switchAccount() {
    await createClient().auth.signOut({ scope: "local" });
    router.replace("/login");
    router.refresh();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const day = Number(form.get("day"));
    if (!name || !Number.isInteger(day) || day < 1 || day > 31) return setError(t("onboarding.invalid"));
    setBusy(true);
    setError(null);
    try {
      await createBudget(createClient(), name, day, t);
      router.replace("/");
      router.refresh();
    } catch {
      setError(t("onboarding.failed"));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full max-w-md flex-col gap-4 rounded-3xl border border-line bg-surface p-6">
      <span className="text-sm text-muted">{t("onboarding.eyebrow")}</span>
      <h1 className="font-display text-2xl font-semibold">{t("onboarding.title")}</h1>
      <p className="text-sm text-muted">{t("onboarding.intro")}</p>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label={t("onboarding.name")} name="name" defaultValue={t("onboarding.defaultName")} required />
      <Field
        label={t("onboarding.day")}
        name="day"
        type="number"
        inputMode="numeric"
        min={1}
        max={31}
        defaultValue={1}
        required
        hint={t("onboarding.dayHint")}
      />
      <Button type="submit" busy={busy}>{t("onboarding.submit")}</Button>
      <Link href="/join" className="self-center text-sm font-semibold text-primary hover:underline">{t("onboarding.haveInvite")}</Link>
      <div className="flex flex-col items-center gap-0.5 text-center text-xs text-muted">
        {email ? <span>{t("onboarding.signedInAs", { email })}</span> : null}
        <button type="button" onClick={switchAccount} className="text-sm font-semibold text-muted hover:underline">{t("onboarding.switchAccount")}</button>
      </div>
    </form>
  );
}
