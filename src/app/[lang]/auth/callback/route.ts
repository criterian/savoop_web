import { fetchAccountLanguage, fetchAccountNumberFormat, isLocale, isNumberFormat, isRecoverySession, matchLocale, parseAcceptLanguage, syncEmailLanguage } from "@savoop/core";
import { NextResponse, type NextRequest } from "next/server";

import { LANG_COOKIE, NUMBER_COOKIE } from "@/i18n/cookie";
import { createClient } from "@/lib/supabase/server";

/**
 * Yönlendirme göreli adresle yapılır: uygulama Coolify'ın vekil sunucusunun arkasında çalışırken request.url
 * iç adresi (https://0.0.0.0:3000) taşır; tarayıcı göreli adresi bulunduğu siteye (savoop.com) göre çözer.
 */
const to = (path: string) => new NextResponse(null, { status: 307, headers: { Location: path } });

/**
 * E-posta onay bağlantısı, şifre sıfırlama bağlantısı ve Google / Apple girişi buraya döner: kod oturuma çevrilir.
 * Sıfırlama bağlantısıyla açılan oturumda önce yeni şifre sorulur (/new-password).
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const res = to(isRecoverySession(data.session?.access_token) ? "/new-password" : "/");
      // Bu tarayıcıda dil seçilmemişse hesapta kayıtlı dil kullanılır
      const cookieLang = request.cookies.get(LANG_COOKIE)?.value;
      let lang = isLocale(cookieLang) ? cookieLang : null;
      if (!lang && data.user) {
        lang = await fetchAccountLanguage(supabase, data.user.id).catch(() => null);
        if (lang) res.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 31536000, sameSite: "lax" });
      }
      // Sayı yazımı da: bu tarayıcıda seçilmemişse hesaptaki
      if (data.user && !isNumberFormat(request.cookies.get(NUMBER_COOKIE)?.value)) {
        const format = await fetchAccountNumberFormat(supabase, data.user.id).catch(() => "auto" as const);
        if (format !== "auto") res.cookies.set(NUMBER_COOKIE, format, { path: "/", maxAge: 31536000, sameSite: "lax" });
      }
      // E-postalar bu dilde gelsin (Google / Apple ile ilk girişte hesapta dil yoktur)
      lang ??= matchLocale(parseAcceptLanguage(request.headers.get("accept-language")));
      await syncEmailLanguage(supabase.auth, data.user, lang).catch(() => {});
      return res;
    }
    return to(`/login?giris=${encodeURIComponent(error.message)}`);
  }
  // Sağlayıcı hatası (ör. kullanıcı vazgeçti): ?error=access_denied&error_description=…
  const providerError = params.get("error_description") ?? params.get("error");
  if (providerError) return to(`/login?giris=${encodeURIComponent(providerError)}`);
  return to("/login?onay=hata");
}
