"use client";

import { authErrorMessage, oauthLabelKey, oauthProviders, type AuthProviders, type OAuthProvider } from "@savoop/core";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

function Mark({ provider }: { provider: OAuthProvider }) {
  if (provider === "apple") {
    return (
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor">
        <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.86-.76-1.47.02-2.83.86-3.59 2.17-1.53 2.65-.39 6.58 1.1 8.73.73 1.05 1.6 2.23 2.73 2.19 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.4 1.2-2.46-.03-.01-2.3-.88-2.3-3.48ZM14.2 6.13c.6-.73 1.01-1.75.9-2.76-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.22Z" />
      </svg>
    );
  }
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.17 3.57-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.95h-4v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58v-3.1h-4a12 12 0 0 0 0 10.78l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.43-3.43A11.95 11.95 0 0 0 12 0 12 12 0 0 0 1.27 6.61l4 3.1C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  );
}

/** Google / Apple ile giriş; yalnızca sunucuda açık olan sağlayıcılar gösterilir */
export function OAuthButtons({ providers, onError }: { providers: AuthProviders; onError: (message: string) => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<OAuthProvider | null>(null);
  const shown = oauthProviders.filter((p) => providers[p]);
  if (!shown.length) return null;

  async function go(provider: OAuthProvider) {
    setBusy(provider);
    const { error } = await createClient().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    // Başarılıysa tarayıcı sağlayıcıya gider; buraya yalnızca hata dönerken gelinir
    if (error) {
      setBusy(null);
      onError(t.msg(authErrorMessage(error.message)));
    }
  }

  const half = shown.length > 1;
  return (
    <div className="flex flex-col gap-4">
      <div className={`grid gap-2.5 ${half ? "grid-cols-2" : ""}`}>
        {shown.map((p) => (
          <button key={p} type="button" disabled={busy != null} onClick={() => go(p)} aria-label={t(oauthLabelKey[p])}
            className={`flex min-h-12 items-center justify-center gap-2.5 rounded-xl border px-3 text-sm font-semibold transition disabled:opacity-60 ${
              p === "apple" ? "border-ink bg-ink text-background hover:opacity-90" : "border-line bg-background text-ink hover:bg-surface-alt"}`}>
            <Mark provider={p} />
            {busy === p ? t("auth.redirecting") : half ? (p === "google" ? "Google" : "Apple") : t(oauthLabelKey[p])}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3 text-xs text-muted" aria-hidden>
        <span className="h-px flex-1 bg-line" />{t("auth.orWithEmail")}<span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
