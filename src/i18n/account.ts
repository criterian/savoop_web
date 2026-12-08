import { fetchAccountLanguage, fetchAccountNumberFormat, isLocale, matchLocale, syncEmailLanguage, type Locale } from "@savoop/core";

import { LANG_COOKIE, NUMBER_COOKIE } from "@/i18n/cookie";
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

/** Girişten sonra: bu tarayıcıda sayı yazımı seçilmemişse hesapta kayıtlı yazım çereze yazılır */
export async function adoptAccountNumberFormat(userId: string): Promise<void> {
  if (document.cookie.split("; ").some((c) => c.startsWith(`${NUMBER_COOKIE}=`))) return;
  try {
    const format = await fetchAccountNumberFormat(createClient(), userId);
    if (format !== "auto") document.cookie = `${NUMBER_COOKIE}=${format}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // okunamazsa dilin yazımı kullanılır
  }
}

/** Bu tarayıcıda geçerli dil: seçilen (çerez), yoksa tarayıcının dili */
export function browserLanguage(): Locale {
  const chosen = document.cookie.split("; ").find((c) => c.startsWith(`${LANG_COOKIE}=`))?.slice(LANG_COOKIE.length + 1);
  return isLocale(chosen) ? chosen : matchLocale([...navigator.languages]);
}

/** E-postalar (şifre sıfırlama, e-posta değişikliği) bu dilde gelsin diye hesaba yazar */
export async function syncBrowserEmailLanguage(lang: Locale = browserLanguage()): Promise<void> {
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    await syncEmailLanguage(supabase.auth, data.user, lang);
  } catch {
    // yazılamazsa e-postalar önceki dilde gelir
  }
}
