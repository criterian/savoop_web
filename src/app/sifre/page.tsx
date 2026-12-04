import type { Metadata } from "next";

import { Logo } from "@/components/logo";

import { NewPasswordForm } from "./new-password-form";

export const metadata: Metadata = { title: "Yeni şifre · Savoop" };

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
