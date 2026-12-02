import { fetchBudget, type Budget } from "@savoop/core";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";

export const BUDGET_COOKIE = "savoop-budget";

/** Oturumdaki kullanıcının bütçesi; yoksa bütçe oluşturma ekranına gönderir */
export async function requireBudget(): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; budget: Budget }> {
  // Veriler kullanıcıya ve bugüne bağlı: her istekte okunur, ön-render sırasında sabitlenmez.
  await connection();
  const supabase = await createClient();
  // Ortak bütçelerde seçim çerezde: savoop-budget
  const preferred = (await cookies()).get(BUDGET_COOKIE)?.value ?? null;
  const budget = await fetchBudget(supabase, preferred);
  if (!budget) redirect("/onboarding");
  return { supabase, budget };
}
