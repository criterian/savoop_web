import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { cookieOptions } from "./supabase-cookies";

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anon = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Sunucu bileşenleri ve server action'lar için; oturum çerezlerden okunur */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(url(), anon(), {
    cookieOptions,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Sunucu bileşeninden çağrıldığında çerez yazılamaz; oturumu proxy.ts yeniler.
        }
      },
    },
  });
}
