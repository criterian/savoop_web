import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/ui";
import { getSession } from "@/lib/admin";

import { MfaForm } from "./mfa-form";

export const metadata: Metadata = { title: "İki adımlı doğrulama" };

export default async function MfaPage() {
  const s = await getSession();
  if (!s.user) redirect("/login");
  if (!s.role) redirect("/denied");
  if (s.aal === "aal2") redirect("/");
  return (
    <AuthShell title="İki adımlı doğrulama" description={s.user.email ?? undefined}>
      <MfaForm />
    </AuthShell>
  );
}
