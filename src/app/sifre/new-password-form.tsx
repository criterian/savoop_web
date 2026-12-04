"use client";

import { authErrorMessage, newPasswordError } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

export function NewPasswordForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") ?? "");
    const problem = newPasswordError(password, String(form.get("confirm") ?? ""));
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const { error: err } = await createClient().auth.updateUser({ password });
      if (err) return setError(authErrorMessage(err.message));
      setDone(true);
      setTimeout(() => {
        router.replace("/");
        router.refresh();
      }, 1200);
    } catch (err) {
      setError(authErrorMessage(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-7">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold">Yeni şifre belirle</h1>
        <p className="text-sm text-muted">Bundan sonra bu şifreyle giriş yapacaksın.</p>
      </div>
      {done ? <Notice>Şifren güncellendi. Bütçene yönlendiriliyorsun…</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Field label="Yeni şifre" name="password" type="password" autoComplete="new-password" required minLength={6} hint="En az 6 karakter" autoFocus />
      <Field label="Yeni şifre (tekrar)" name="confirm" type="password" autoComplete="new-password" required minLength={6} />
      <Button type="submit" busy={busy} disabled={done}>Şifreyi kaydet</Button>
    </form>
  );
}
