import { displayNameOf, fetchMyAccount, initials, type MyAccount } from "@savoop/core";
import { connection } from "next/server";
import { cache } from "react";

import { createClient } from "@/lib/supabase/server";

export interface AccountInfo {
  email: string | null;
  account: MyAccount | null;
  name: string;
  initials: string;
  isPro: boolean;
}

/** Oturumdaki kullanıcının hesap ve üyelik bilgisi; aynı istekte bir kez okunur */
export const getAccount = cache(async (): Promise<AccountInfo> => {
  // Kullanıcıya bağlı: her istekte okunur
  await connection();
  const supabase = await createClient();
  const [{ data }, account] = await Promise.all([
    supabase.auth.getUser(),
    fetchMyAccount(supabase).catch(() => null),
  ]);
  const email = data.user?.email ?? null;
  return {
    email, account,
    name: displayNameOf(account?.display_name, email),
    initials: initials(account?.display_name, email),
    isPro: account?.tier === "pro",
  };
});
