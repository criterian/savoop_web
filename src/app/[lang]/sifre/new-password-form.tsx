"use client";

import { authErrorMessage, newPasswordError } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

export function NewPasswordForm() {
  const router = useRouter();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    const problem = newPasswordError(password, String(form.get("confirm") ?? ""));
    setError(problem ? t.msg(problem) : null);
    if (problem) return;
    setBusy(true);
    try {
      const { error: err } = await createClient().auth.updateUser({ password });
      if (err) return setError(t.msg(authErrorMessage(err.message)));
      setDone(true);
      setTimeout(() => {
        router.replace("/");
        router.refresh();
      }, 1200);
    } catch (err) {
      setError(t.msg(authErrorMessage(err instanceof Error ? err.message : String(err))));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-7">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold">{t("auth.newPassword.title")}</h1>
        <p className="text-sm text-muted">{t("auth.newPassword.subtitle")}</p>
      </div>
      {done ? <Notice>{t("auth.newPassword.done")}</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Field label={t("auth.newPassword.label")} name="password" type="password" autoComplete="new-password" required minLength={6} hint={t("auth.newPassword.hint")} autoFocus />
      <Field label={t("auth.newPassword.confirm")} name="confirm" type="password" autoComplete="new-password" required minLength={6} />
      <Button type="submit" busy={busy} disabled={done}>{t("auth.newPassword.submit")}</Button>
    </form>
  );
}
