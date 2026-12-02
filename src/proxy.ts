import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/auth"];
const INVITE_COOKIE = "savoop-invite";

/** Her istekte Supabase oturumunu yeniler; giriş yapmamış kullanıcıyı /login'e yönlendirir. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const { data } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  // Davet bağlantısı: oturum yoksa kodu çerezde tut, girişten sonra davete geri dön
  const invite = /^\/join\/([A-Za-z0-9-]{12,16})$/.exec(path)?.[1];
  if (!data.user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const res = NextResponse.redirect(url);
    if (invite) res.cookies.set(INVITE_COOKIE, invite, { path: "/", maxAge: 60 * 60 * 24 * 7, sameSite: "lax", httpOnly: true });
    return res;
  }
  const pending = request.cookies.get(INVITE_COOKIE)?.value;
  if (data.user && pending && !path.startsWith("/join") && !path.startsWith("/auth")) {
    const url = request.nextUrl.clone();
    url.pathname = `/join/${pending}`;
    url.search = "";
    const res = NextResponse.redirect(url);
    res.cookies.delete(INVITE_COOKIE);
    return res;
  }
  if (data.user && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
