import { inviteCodeFrom } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { JoinInvite } from "@/components/join-invite";
import { Logo } from "@/components/logo";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("join.metaTitle")} · Savoop` };
}

export default async function JoinPage({ params }: PageProps<"/[lang]/join/[[...code]]">) {
  const { t } = await getI18n();
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="flex w-full max-w-md flex-col gap-5">
        <Logo className="h-8 w-auto self-start text-ink" />
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">{t("join.eyebrow")}</span>
          <h1 className="font-display text-2xl font-bold">{t("join.title")}</h1>
          <p className="text-sm text-muted">{t("join.body")}</p>
        </div>
        <Suspense fallback={<p className="text-sm text-muted">{t("common.loading")}</p>}>
          <Join params={params} />
        </Suspense>
        <Link href="/" className="self-start text-sm font-semibold text-primary hover:underline"><span className="inline-block rtl:rotate-180">‹</span> {t("join.backToApp")}</Link>
      </div>
    </main>
  );
}

async function Join({ params }: { params: PageProps<"/[lang]/join/[[...code]]">["params"] }) {
  const { code } = await params;
  let raw = code?.[0] ?? "";
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // bozuk kodlama: olduğu gibi dene
  }
  return <JoinInvite initialCode={raw ? inviteCodeFrom(raw) : ""} />;
}
