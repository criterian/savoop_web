import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Sunucu bileşenleri ve route handler'lar için; oturum çerezlerden okunur */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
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
