"use client";

import { authErrorMessage, resetSentMessage, type AuthProviders } from "@savoop/core";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { adoptAccountLanguage, adoptAccountNumberFormat, syncBrowserEmailLanguage } from "@/i18n/account";
import { useI18n } from "@/i18n/client";

import { OAuthButtons } from "./oauth-buttons";

export function LoginForm({ providers }: { providers: AuthProviders }) {
  const router = useRouter();
  const params = useSearchParams();
  const { t, locale } = useI18n();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    params.get("onay") === "hata" ? t("auth.confirmLinkInvalid")
      : params.get("giris") ? t.msg(authErrorMessage(params.get("giris")!)) : null,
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
        if (err) return setError(t.msg(authErrorMessage(err.message)));
        setInfo(t.msg(resetSentMessage(email)));
        setMode("signin");
      } catch (err) {
        setError(t.msg(authErrorMessage(err instanceof Error ? err.message : String(err))));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (password.length < 6) return setError(t("auth.error.passwordMin6"));
    setBusy(true);
    const supabase = createClient();
    try {
      if (signin) {
        const { data, error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) return setError(t.msg(authErrorMessage(err.message)));
        await adoptAccountLanguage(data.user.id);
        await adoptAccountNumberFormat(data.user.id);
        await syncBrowserEmailLanguage();
        router.replace("/");
        router.refresh();
      } else {
        const { data, error: err } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback`, data: { language: locale } },
        });
        if (err) return setError(t.msg(authErrorMessage(err.message)));
        if (data.session) {
          router.replace("/");
          router.refresh();
        } else {
          setInfo(t("auth.confirmSent", { email }));
          setMode("signin");
        }
      }
    } catch (err) {
      setError(t.msg(authErrorMessage(err instanceof Error ? err.message : String(err))));
    } finally {
      setBusy(false);
    }
  }

  const forgot = mode === "forgot";
  const title = t(forgot ? "auth.forgotTitle" : signin ? "auth.signInTitle" : "auth.signUpTitle");
  const subtitle = t(forgot ? "auth.forgotSubtitle" : signin ? "auth.signInSubtitle" : "auth.signUpSubtitle");

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-7">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted">{subtitle}</p>
      </div>

      {/* Giriş / kayıt geçişi */}
      {!forgot && (
        <div role="tablist" aria-label={t("auth.modeAria")} className="grid grid-cols-2 rounded-xl bg-surface-alt p-1">
          {(["signin", "signup"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => switchMode(m)}
              className={`min-h-9 rounded-lg text-sm font-semibold transition ${
                mode === m ? "bg-tab-on text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
              {t(m === "signin" ? "auth.signIn" : "auth.signUp")}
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
          <span className="sr-only">{t("auth.email")}</span>
          <input name="email" type="email" autoComplete="email" required placeholder={t("auth.email")} autoFocus={forgot}
            className="min-h-12 w-full bg-transparent text-base outline-none placeholder:text-muted" />
        </label>
        {!forgot && (
          <>
            <div className="ms-10 h-px bg-line" />
            <label className="flex items-center gap-3 px-3.5">
              <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
              <span className="sr-only">{t(signin ? "auth.password" : "auth.passwordMin")}</span>
              <input name="password" type={showPassword ? "text" : "password"} autoComplete={signin ? "current-password" : "new-password"}
                required minLength={6} placeholder={t(signin ? "auth.password" : "auth.passwordMin")}
                className="min-h-12 w-full bg-transparent text-base outline-none placeholder:text-muted" />
              <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={t(showPassword ? "auth.hidePassword" : "auth.showPassword")}
                className="-me-2 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-ink">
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
          {t("auth.forgot")}
        </button>
      )}

      <Button type="submit" busy={busy}>{t(forgot ? "auth.sendReset" : signin ? "auth.signIn" : "auth.createAccount")}</Button>
      {forgot && (
        <button type="button" onClick={() => switchMode("signin")} className="min-h-11 text-sm font-semibold text-primary hover:underline">
          {t("auth.backToSignIn")}
        </button>
      )}
    </form>
  );
}
