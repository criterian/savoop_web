import { isRecoverySession } from "@savoop/core";
import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

/**
 * Yönlendirme göreli adresle yapılır: uygulama Coolify'ın vekil sunucusunun arkasında çalışırken request.url
 * iç adresi (https://0.0.0.0:3000) taşır; tarayıcı göreli adresi bulunduğu siteye (savoop.com) göre çözer.
 */
const to = (path: string) => new NextResponse(null, { status: 307, headers: { Location: path } });

/**
 * E-posta onay bağlantısı, şifre sıfırlama bağlantısı ve Google / Apple girişi buraya döner: kod oturuma çevrilir.
 * Sıfırlama bağlantısıyla açılan oturumda önce yeni şifre sorulur (/sifre).
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return to(isRecoverySession(data.session?.access_token) ? "/sifre" : "/");
    return to(`/login?giris=${encodeURIComponent(error.message)}`);
  }
  // Sağlayıcı hatası (ör. kullanıcı vazgeçti): ?error=access_denied&error_description=…
  const providerError = params.get("error_description") ?? params.get("error");
  if (providerError) return to(`/login?giris=${encodeURIComponent(providerError)}`);
  return to("/login?onay=hata");
}
