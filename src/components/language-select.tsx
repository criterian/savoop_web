"use client";

import { localeNames, locales, type Locale } from "@savoop/core";
import { useState } from "react";

import { useI18n } from "@/i18n/client";
import { syncBrowserEmailLanguage } from "@/i18n/account";
import { LANG_COOKIE } from "@/i18n/cookie";
import { createClient } from "@/lib/supabase/client";

/**
 * Uygulamanın dili. "Cihaz dili" seçiliyse tarayıcının dili izlenir (desteklenmiyorsa İngilizce).
 * Seçim bu tarayıcıda çerezde ve hesapta saklanır; sayfa yeni dille yeniden yüklenir.
 */
export function LanguageSelect({ current }: { current: Locale | null }) {
  const { t } = useI18n();
  const [value, setValue] = useState<string>(current ?? "");
  const [busy, setBusy] = useState(false);

  async function change(next: string) {
    setValue(next);
    setBusy(true);
    document.cookie = next
      ? `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`
      : `${LANG_COOKIE}=; path=/; max-age=0; samesite=lax`;
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (data.user) await supabase.from("profiles").update({ language: (next || null) as Locale | null }).eq("id", data.user.id);
      await syncBrowserEmailLanguage();
    } catch {
      // hesapta saklanamazsa yalnızca bu tarayıcıda geçerli olur
    }
    window.location.reload();
  }

  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold">
      {t("settings.language.label")}
      <select value={value} disabled={busy} onChange={(e) => change(e.target.value)}
        className="min-h-11 rounded-xl border border-line bg-background px-3 text-base font-normal outline-none focus:ring-2 focus:ring-primary disabled:opacity-60">
        <option value="">{t("settings.language.device")}</option>
        {locales.map((l) => (
          <option key={l} value={l} lang={l}>{localeNames[l]}</option>
        ))}
      </select>
    </label>
  );
}
