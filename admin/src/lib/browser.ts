import { createBrowserClient } from "@supabase/ssr";

import { cookieOptions } from "./supabase-cookies";

/** Tarayıcı tarafı istemci (giriş ve iki adımlı doğrulama ekranları) */
export function createBrowser() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookieOptions });
}
