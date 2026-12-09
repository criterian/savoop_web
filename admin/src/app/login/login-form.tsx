"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { createBrowser } from "@/lib/browser";
import { buttonClass, inputClass } from "@/components/ui";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(form: FormData) {
    setBusy(true);
    setError(null);
    const { error } = await createBrowser().auth.signInWithPassword({
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
    if (error) {
      setBusy(false);
      setError(error.message.toLowerCase().includes("invalid") ? "E-posta ya da şifre hatalı." : "Giriş yapılamadı. Tekrar dene.");
      return;
    }
    router.replace("/mfa");
    router.refresh();
  }

  return (
    <form action={submit} className="space-y-4">
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">E-posta</span>
        <input name="email" type="email" required autoComplete="username" className={inputClass} />
      </label>
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Şifre</span>
        <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
      </label>
      {error ? <p role="alert" className="text-sm text-accent-text">{error}</p> : null}
      <button type="submit" disabled={busy} className={`${buttonClass} w-full`}>{busy ? "Giriş yapılıyor…" : "Giriş yap"}</button>
      <p className="text-xs text-muted">
        Hesabına yalnızca Google ya da Apple ile giriyorsan önce Savoop uygulamasında Ayarlar › Şifre bölümünden bir şifre belirle.
      </p>
    </form>
  );
}
