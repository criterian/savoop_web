import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Submit } from "@/components/action-form";
import { AuthShell, ghostButtonClass } from "@/components/ui";
import { getSession } from "@/lib/admin";

import { signOut } from "../actions";

export const metadata: Metadata = { title: "Yetki yok" };

export default async function DeniedPage() {
  const s = await getSession();
  if (!s.user) redirect("/login");
  if (s.role) redirect("/");
  return (
    <AuthShell title="Bu panele erişimin yok" description={`${s.user.email ?? ""} hesabı yönetici değil.`}>
      <form action={signOut}>
        <Submit className={`${ghostButtonClass} w-full`} pendingText="Çıkılıyor…">Çıkış yap</Submit>
      </form>
    </AuthShell>
  );
}
