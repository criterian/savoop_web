"use client";

import { authErrorMessage, type AuthProviders } from "@savoop/core";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

import { OAuthButtons } from "./oauth-buttons";

export function LoginForm({ providers }: { providers: AuthProviders }) {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get("onay") === "hata" ? "Onay bağlantısı geçersiz ya da süresi dolmuş. Giriş yapmayı dene."
      : params.get("giris") ? authErrorMessage(params.get("giris")!) : null,
  );
  const [info, setInfo] = useState<string | null>(null);
  const signin = mode === "signin";

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setError(null);
    setInfo(null);
    if (password.length < 6) return setError("Şifre en az 6 karakter olmalı.");
    setBusy(true);
    const supabase = createClient();
    try {
      if (signin) {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) return setError(authErrorMessage(err.message));
        router.replace("/");
        router.refresh();
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
        });
        if (err) return setError(authErrorMessage(err.message));
        if (data.session) {
          router.replace("/");
          router.refresh();
        } else {
          setInfo(`${email} adresine bir onay bağlantısı gönderdik. Bağlantıya tıkladığında giriş yapmış olacaksın.`);
          setMode("signin");
        }
      }
    } catch (err) {
      setError(authErrorMessage(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-6" noValidate={false}>
      <h1 className="font-display text-2xl font-semibold">{signin ? "Giriş yap" : "Hesap oluştur"}</h1>
      {info && <Notice>{info}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <OAuthButtons providers={providers} onError={setError} />
      <Field label="E-posta" name="email" type="email" autoComplete="email" required placeholder="ornek@eposta.com" />
      <Field
        label="Şifre"
        name="password"
        type="password"
        autoComplete={signin ? "current-password" : "new-password"}
        required
        minLength={6}
        hint={signin ? undefined : "En az 6 karakter"}
      />
      <Button type="submit" busy={busy}>{signin ? "Giriş yap" : "Hesap oluştur"}</Button>
      <button
        type="button"
        className="min-h-11 text-sm font-semibold text-primary hover:underline"
        onClick={() => {
          setMode(signin ? "signup" : "signin");
          setError(null);
        }}
      >
        {signin ? "Hesabın yok mu? Kayıt ol" : "Zaten hesabın var mı? Giriş yap"}
      </button>
    </form>
  );
}
