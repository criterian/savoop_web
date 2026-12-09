"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { buttonClass, ghostButtonClass, inputClass } from "@/components/ui";
import { createBrowser } from "@/lib/browser";

type Enroll = { factorId: string; qr: string; secret: string };

/**
 * Doğrulama uygulaması (Google Authenticator, 1Password, Authy…) ile 6 haneli kod.
 * Kayıtlı doğrulayıcı yoksa önce QR kodla kurulur; varsa yalnızca kod istenir.
 */
export function MfaForm() {
  const router = useRouter();
  const started = useRef(false);
  const [mode, setMode] = useState<"loading" | "enroll" | "verify">("loading");
  const [enroll, setEnroll] = useState<Enroll | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      const mfa = createBrowser().auth.mfa;
      const { data, error } = await mfa.listFactors();
      if (error) return setError("Doğrulama bilgisi alınamadı. Sayfayı yenile.");
      const verified = data.totp.find((f) => f.status === "verified");
      if (verified) {
        setFactorId(verified.id);
        setMode("verify");
        return;
      }
      // Yarım kalmış kurulumları temizle, yenisini başlat
      for (const f of data.all.filter((f) => f.factor_type === "totp" && f.status !== "verified")) {
        await mfa.unenroll({ factorId: f.id });
      }
      const res = await mfa.enroll({ factorType: "totp", friendlyName: "Savoop Yönetim", issuer: "Savoop Yönetim" });
      if (res.error) return setError("Kurulum başlatılamadı. Sunucuda iki adımlı doğrulama açık olmayabilir.");
      setEnroll({ factorId: res.data.id, qr: res.data.totp.qr_code, secret: res.data.totp.secret });
      setFactorId(res.data.id);
      setMode("enroll");
    })();
  }, []);

  async function submit(form: FormData) {
    if (!factorId) return;
    setBusy(true);
    setError(null);
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    const { error } = await createBrowser().auth.mfa.challengeAndVerify({ factorId, code });
    if (error) {
      setBusy(false);
      setError("Kod doğrulanamadı. Uygulamadaki güncel kodu gir.");
      return;
    }
    router.replace("/");
    router.refresh();
  }

  async function signOut() {
    await createBrowser().auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {mode === "loading" && !error ? <p className="text-sm text-muted">Hazırlanıyor…</p> : null}
      {mode === "enroll" && enroll ? (
        <div className="space-y-3">
          <p className="text-sm">
            Doğrulama uygulamanla bu QR kodu okut. Panel her girişte bu uygulamadaki 6 haneli kodu isteyecek.
          </p>
          {/* Supabase QR kodu SVG veri adresi olarak döner */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enroll.qr} alt="Doğrulama uygulaması için QR kod" className="mx-auto h-48 w-48 rounded-xl bg-white p-2" />
          <details className="text-xs text-muted">
            <summary className="cursor-pointer">QR okutamıyorsan anahtarı elle gir</summary>
            <code className="mt-2 block break-all rounded-lg bg-surface-alt p-2 font-mono text-ink">{enroll.secret}</code>
          </details>
        </div>
      ) : null}
      {mode !== "loading" ? (
        <form action={submit} className="space-y-3">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">6 haneli kod</span>
            <input
              name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus autoComplete="one-time-code"
              className={`${inputClass} text-center font-mono text-lg tracking-[0.4em]`}
            />
          </label>
          <button type="submit" disabled={busy} className={`${buttonClass} w-full`}>{busy ? "Doğrulanıyor…" : "Doğrula"}</button>
        </form>
      ) : null}
      {error ? <p role="alert" className="text-sm text-accent-text">{error}</p> : null}
      <button type="button" onClick={signOut} className={`${ghostButtonClass} w-full`}>Çıkış yap</button>
    </div>
  );
}
