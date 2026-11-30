import { fetchBudget, type Budget } from "@savoop/core";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

/** Oturumdaki kullanıcının bütçesi; yoksa bütçe oluşturma ekranına gönderir */
export async function requireBudget(): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; budget: Budget }> {
  const supabase = await createClient();
  const budget = await fetchBudget(supabase);
  if (!budget) redirect("/onboarding");
  return { supabase, budget };
}
