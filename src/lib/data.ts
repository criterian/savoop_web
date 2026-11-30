import { fetchBudget, type Budget } from "@savoop/core";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";

/** Oturumdaki kullanıcının bütçesi; yoksa bütçe oluşturma ekranına gönderir */
export async function requireBudget(): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; budget: Budget }> {
  // Veriler kullanıcıya ve bugüne bağlı: her istekte okunur, ön-render sırasında sabitlenmez.
  await connection();
  const supabase = await createClient();
  const budget = await fetchBudget(supabase);
  if (!budget) redirect("/onboarding");
  return { supabase, budget };
}
