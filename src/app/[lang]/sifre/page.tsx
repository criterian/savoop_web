import type { Metadata } from "next";

import { Logo } from "@/components/logo";
import { getI18n } from "@/i18n/server";

import { NewPasswordForm } from "./new-password-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("auth.newPassword.label")} · Savoop` };
}

/** Şifre sıfırlama bağlantısından sonra (ya da hesaptayken) yeni şifre belirleme */
export default function NewPasswordPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="flex w-full max-w-sm flex-col gap-7">
        <Logo className="h-8 w-auto self-start text-ink" />
        <NewPasswordForm />
      </div>
    </main>
  );
}
