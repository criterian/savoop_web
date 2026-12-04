import { fetchAuthProviders } from "@savoop/core";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Logo } from "@/components/logo";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Giriş · Savoop" };

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="flex w-full max-w-sm flex-col gap-7">
        <Logo className="h-8 w-auto self-start text-ink" />
        <Suspense fallback={<div className="h-[30rem] animate-pulse rounded-3xl border border-line bg-surface" aria-label="Yükleniyor" />}>
          <LoginWithProviders />
        </Suspense>
      </div>
    </main>
  );
}

/** Google / Apple sunucuda açılıp kapanabilir: her istekte okunur */
async function LoginWithProviders() {
  await connection();
  const providers = await fetchAuthProviders(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  return <LoginForm providers={providers} />;
}
