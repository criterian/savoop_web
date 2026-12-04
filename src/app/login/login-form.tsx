"use client";

import { authErrorMessage, resetSentMessage, type AuthProviders } from "@savoop/core";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

import { OAuthButtons } from "./oauth-buttons";

export function LoginForm({ providers }: { providers: AuthProviders }) {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get("onay") === "hata" ? "Onay bağlantısı geçersiz ya da süresi dolmuş. Giriş yapmayı dene."
      : params.get("giris") ? authErrorMessage(params.get("giris")!) : null,
  );
  const [info, setInfo] = useState<string | null>(null);
  const signin = mode === "signin";
  const [showPassword, setShowPassword] = useState(false);
  const switchMode = (m: "signin" | "signup" | "forgot") => {
    setMode(m);
    setError(null);
    setInfo(null);
  };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setError(null);
    setInfo(null);
    if (mode === "forgot") {
      setBusy(true);
      try {
        const { error: err } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback` });
        if (err) return setError(authErrorMessage(err.message));
        setInfo(resetSentMessage(email));
        setMode("signin");
      } catch (err) {
        setError(authErrorMessage(err instanceof Error ? err.message : String(err)));
      } finally {
        setBusy(false);
      }
      return;
    }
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

  const forgot = mode === "forgot";
  const title = forgot ? "Şifreni sıfırla" : signin ? "Tekrar hoş geldin" : "Hesabını oluştur";
  const subtitle = forgot ? "E-posta adresini yaz, yeni şifre belirlemen için bir bağlantı gönderelim."
    : signin ? "Bütçene kaldığın yerden devam et." : "Dönem sonunda ne kalacağını önceden bil.";

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-7">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted">{subtitle}</p>
      </div>

      {/* Giriş / kayıt geçişi */}
      {!forgot && (
        <div role="tablist" aria-label="Giriş ya da kayıt" className="grid grid-cols-2 rounded-xl bg-surface-alt p-1">
          {(["signin", "signup"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchMode(m)}
              className={`min-h-9 rounded-lg text-sm font-semibold transition ${
                mode === m ? "bg-tab-on text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
              {m === "signin" ? "Giriş yap" : "Kayıt ol"}
            </button>
          ))}
        </div>
      )}

      {info && <Notice>{info}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {!forgot && <OAuthButtons providers={providers} onError={setError} />}

      {/* E-posta ve şifre tek kutuda */}
      <div className="overflow-hidden rounded-xl border border-line bg-background focus-within:ring-2 focus-within:ring-primary">
        <label className="flex items-center gap-3 px-3.5">
          <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>
          <span className="sr-only">E-posta</span>
          <input name="email" type="email" autoComplete="email" required placeholder="E-posta" autoFocus={forgot}
            className="min-h-12 w-full bg-transparent text-base outline-none placeholder:text-muted" />
        </label>
        {!forgot && (
          <>
            <div className="ml-10 h-px bg-line" />
            <label className="flex items-center gap-3 px-3.5">
              <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
              <span className="sr-only">Şifre{signin ? "" : " (en az 6 karakter)"}</span>
              <input name="password" type={showPassword ? "text" : "password"} autoComplete={signin ? "current-password" : "new-password"}
                required minLength={6} placeholder={signin ? "Şifre" : "Şifre (en az 6 karakter)"}
                className="min-h-12 w-full bg-transparent text-base outline-none placeholder:text-muted" />
              <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Şifreyi gizle" : "Şifreyi göster"}
                className="-mr-2 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-ink">
                <svg aria-hidden viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" />
                  {showPassword ? <path d="M4 4l16 16" /> : null}
                </svg>
              </button>
            </label>
          </>
        )}
      </div>

      {signin && (
        <button type="button" onClick={() => switchMode("forgot")} className="-mt-2 self-end text-sm font-semibold text-primary hover:underline">
          Şifremi unuttum
        </button>
      )}

      <Button type="submit" busy={busy}>{forgot ? "Sıfırlama bağlantısı gönder" : signin ? "Giriş yap" : "Hesap oluştur"}</Button>
      {forgot && (
        <button type="button" onClick={() => switchMode("signin")} className="min-h-11 text-sm font-semibold text-primary hover:underline">
          Girişe dön
        </button>
      )}
    </form>
  );
}
