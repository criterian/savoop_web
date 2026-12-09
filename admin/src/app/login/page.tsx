import type { Metadata } from "next";

import { AuthShell } from "@/components/ui";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Giriş" };

export default function LoginPage() {
  return (
    <AuthShell title="Yönetim paneline giriş" description="Savoop hesabınla giriş yap. Ardından iki adımlı doğrulama istenir.">
      <LoginForm />
    </AuthShell>
  );
}
