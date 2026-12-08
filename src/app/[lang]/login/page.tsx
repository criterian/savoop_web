import { fetchAuthProviders } from "@savoop/core";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";

import { Logo } from "@/components/logo";
import { getI18n } from "@/i18n/server";

import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("auth.signIn")} · Savoop` };
}

export default async function LoginPage() {
  const { t } = await getI18n();
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="flex w-full max-w-sm flex-col gap-7">
        <Logo className="h-8 w-auto self-start text-ink" />
        <Suspense fallback={<div className="h-[30rem] animate-pulse rounded-3xl border border-line bg-surface" aria-label={t("common.loading")} />}>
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
