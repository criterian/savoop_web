import { fetchAuthProviders } from "@savoop/core";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Logo } from "@/components/logo";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Giriş · Savoop" };

export default async function LoginPage() {
  // Sağlayıcılar sunucuda açılıp kapanabilir: her istekte okunur
  await connection();
  const providers = await fetchAuthProviders(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="flex w-full max-w-md flex-col gap-6">
        <div className="flex flex-col gap-4 rounded-3xl bg-hero p-6 text-white">
          <h1>
            <Logo className="h-11 w-auto text-white" />
          </h1>
          <p className="text-sm text-hero-muted">
            Kart, taksit ve faturalarını tek yerde gör; dönem sonunda ne kalacağını önceden bil.
          </p>
        </div>
        <Suspense>
          <LoginForm providers={providers} />
        </Suspense>
      </div>
    </main>
  );
}
