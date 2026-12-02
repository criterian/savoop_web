import { inviteCodeFrom } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { JoinInvite } from "@/components/join-invite";
import { Logo } from "@/components/logo";

export const metadata: Metadata = { title: "Ortak bütçeye katıl · Savoop" };

export default function JoinPage({ params }: PageProps<"/join/[[...code]]">) {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="flex w-full max-w-md flex-col gap-5">
        <Logo className="h-8 w-auto self-start text-ink" />
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">Ortak bütçe</span>
          <h1 className="font-display text-2xl font-bold">Davetle katıl</h1>
          <p className="text-sm text-muted">Eşin ya da ailenden biri seni bütçesine davet ettiyse aynı hesapları, ödemeleri ve projeksiyonu birlikte takip edersiniz.</p>
        </div>
        <Suspense fallback={<p className="text-sm text-muted">Yükleniyor…</p>}>
          <Join params={params} />
        </Suspense>
        <Link href="/" className="self-start text-sm font-semibold text-primary hover:underline">‹ Uygulamaya dön</Link>
      </div>
    </main>
  );
}

async function Join({ params }: { params: PageProps<"/join/[[...code]]">["params"] }) {
  const { code } = await params;
  let raw = code?.[0] ?? "";
  try {
    raw = decodeURIComponent(raw);
  } catch {
    // bozuk kodlama: olduğu gibi dene
  }
  return <JoinInvite initialCode={raw ? inviteCodeFrom(raw) : ""} />;
}
