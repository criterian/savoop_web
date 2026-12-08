import { createServerClient } from "@supabase/ssr";
import { isLocale, isNumberFormat, matchLocale, parseAcceptLanguage, type Locale } from "@savoop/core";
import { NextResponse, type NextRequest } from "next/server";

import { LANG_COOKIE, langParam, NUMBER_COOKIE, parseLangParam } from "@/i18n/cookie";

const PUBLIC_PATHS = ["/login", "/auth"];
const INVITE_COOKIE = "savoop-invite";

/** Kullanıcının dili: seçtiği dil, yoksa tarayıcının dil tercihi, o da desteklenmiyorsa İngilizce */
function requestLocale(request: NextRequest): Locale {
  const chosen = request.cookies.get(LANG_COOKIE)?.value;
  if (isLocale(chosen)) return chosen;
  return matchLocale(parseAcceptLanguage(request.headers.get("accept-language")));
}

/**
 * Her istekte Supabase oturumunu yeniler; giriş yapmamış kullanıcıyı /login'e yönlendirir.
 * Sayfalar app/[lang] altındadır: adres değişmeden istek kullanıcının diline yönlendirilir (/accounts → /tr/accounts).
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const first = path.split("/")[1];
  const prefixed = parseLangParam(first) !== null;
  const locale = requestLocale(request);
  const chosenFormat = request.cookies.get(NUMBER_COOKIE)?.value;
  const numberFormat = isNumberFormat(chosenFormat) ? chosenFormat : "auto";
  const target = () => {
    if (prefixed) return null; // dil öneki zaten var
    const url = request.nextUrl.clone();
    url.pathname = `/${langParam(locale, numberFormat)}${path === "/" ? "" : path}`;
    return url;
  };
  const pass = () => {
    const url = target();
    const res = url ? NextResponse.rewrite(url, { request }) : NextResponse.next({ request });
    // Aynı adres dile ve sayı yazımına göre farklı içerik döndürür
    res.headers.set("Vary", "Accept-Language, Cookie");
    return res;
  };

  let response = pass();
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = pass();
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getUser();
  const appPath = prefixed ? path.slice(first.length + 1) || "/" : path;
  const isPublic = PUBLIC_PATHS.some((p) => appPath === p || appPath.startsWith(`${p}/`));

  // Davet bağlantısı: oturum yoksa kodu çerezde tut, girişten sonra davete geri dön
  const invite = /^\/join\/([A-Za-z0-9-]{12,16})$/.exec(appPath)?.[1];
  if (!data.user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const res = NextResponse.redirect(url);
    if (invite) res.cookies.set(INVITE_COOKIE, invite, { path: "/", maxAge: 60 * 60 * 24 * 7, sameSite: "lax", httpOnly: true });
    return res;
  }
  const pending = request.cookies.get(INVITE_COOKIE)?.value;
  if (data.user && pending && !appPath.startsWith("/join") && !appPath.startsWith("/auth")) {
    const url = request.nextUrl.clone();
    url.pathname = `/join/${pending}`;
    url.search = "";
    const res = NextResponse.redirect(url);
    res.cookies.delete(INVITE_COOKIE);
    return res;
  }
  if (data.user && appPath === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|email-templates/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
