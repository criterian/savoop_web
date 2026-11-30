import type { Metadata } from "next";

import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Bütçeni oluştur · Savoop" };

export default function OnboardingPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <OnboardingForm />
    </main>
  );
}
