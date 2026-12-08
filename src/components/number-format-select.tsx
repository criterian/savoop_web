"use client";

import { numberFormats, numberFormatSample, saveAccountNumberFormat, type NumberFormatId } from "@savoop/core";
import { useState } from "react";

import { useI18n } from "@/i18n/client";
import { NUMBER_COOKIE } from "@/i18n/cookie";
import { createClient } from "@/lib/supabase/client";

/**
 * Sayı yazımı: binlik ve ondalık ayracı (1,234.56 · 1.234,56 · 1 234,56 · 1'234.56). "Dilin yazımı" seçiliyse dil belirler.
 * Seçim bu tarayıcıda çerezde ve hesapta saklanır; sayfa yeni yazımla yeniden yüklenir.
 */
export function NumberFormatSelect() {
  const { t, locale, f } = useI18n();
  const [value, setValue] = useState<NumberFormatId>(f.numberFormat);
  const [busy, setBusy] = useState(false);

  async function change(next: NumberFormatId) {
    setValue(next);
    setBusy(true);
    document.cookie = next === "auto"
      ? `${NUMBER_COOKIE}=; path=/; max-age=0; samesite=lax`
      : `${NUMBER_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (data.user) await saveAccountNumberFormat(supabase, data.user.id, next);
    } catch {
      // hesapta saklanamazsa yalnızca bu tarayıcıda geçerli olur
    }
    window.location.reload();
  }

  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold">
      {t("settings.numberFormat.label")}
      <select value={value} disabled={busy} onChange={(e) => change(e.target.value as NumberFormatId)}
        className="min-h-11 rounded-xl border border-line bg-background px-3 text-base font-normal tabular-nums outline-none focus:ring-2 focus:ring-primary disabled:opacity-60">
        {numberFormats.map((nf) => (
          <option key={nf} value={nf}>
            {nf === "auto" ? t("settings.numberFormat.auto", { sample: numberFormatSample(locale, "auto") }) : numberFormatSample(locale, nf)}
          </option>
        ))}
      </select>
      <span className="text-xs font-normal text-muted">{t("settings.numberFormat.hint")}</span>
    </label>
  );
}
