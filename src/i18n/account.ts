import { fetchAccountLanguage } from "@savoop/core";

import { LANG_COOKIE } from "@/i18n/cookie";
import { createClient } from "@/lib/supabase/client";

/**
 * Girişten sonra: bu tarayıcıda dil seçilmemişse hesapta kayıtlı dil (başka cihazda seçilmiş olabilir) çereze yazılır.
 */
export async function adoptAccountLanguage(userId: string): Promise<void> {
  if (document.cookie.split("; ").some((c) => c.startsWith(`${LANG_COOKIE}=`))) return;
  try {
    const lang = await fetchAccountLanguage(createClient(), userId);
    if (lang) document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // okunamazsa tarayıcının dili kullanılır
  }
}
