import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

/** E-posta onay bağlantısı ve Google / Apple girişi buraya döner: kod oturuma çevrilir */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/", request.url));
    return NextResponse.redirect(new URL(`/login?giris=${encodeURIComponent(error.message)}`, request.url));
  }
  // Sağlayıcı hatası (ör. kullanıcı vazgeçti): ?error=access_denied&error_description=…
  const providerError = params.get("error_description") ?? params.get("error");
  if (providerError) return NextResponse.redirect(new URL(`/login?giris=${encodeURIComponent(providerError)}`, request.url));
  return NextResponse.redirect(new URL("/login?onay=hata", request.url));
}
