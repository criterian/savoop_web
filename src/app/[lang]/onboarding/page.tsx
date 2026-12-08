import type { Metadata } from "next";

import { OnboardingForm } from "./onboarding-form";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("onboarding.title")} · Savoop` };
}

export default function OnboardingPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <OnboardingForm />
    </main>
  );
}
