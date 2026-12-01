import { fetchCountryMinRate } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Sidebar } from "@/components/sidebar";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { requireBudget } from "@/lib/data";

import { BudgetForm } from "./budget-form";
import { MinRateForm } from "./min-rate-form";

export const metadata: Metadata = { title: "Ayarlar · Savoop" };

export default function SettingsPage() {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active="/settings" />
      <main className="flex min-w-0 max-w-2xl flex-1 flex-col gap-5 px-4 py-6 md:px-8 md:py-7">
        <h1 className="font-display text-2xl font-semibold">Ayarlar</h1>
        <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-sm font-semibold">Görünüm</h2>
            <p className="text-xs text-muted">Sistem seçiliyse cihazının açık / koyu ayarı izlenir. Seçim bu tarayıcıda saklanır.</p>
          </div>
          <div className="max-w-sm"><ThemeToggle /></div>
        </section>
        <Suspense fallback={<p className="text-sm text-muted">Yükleniyor…</p>}>
          <Settings />
        </Suspense>
      </main>
    </div>
  );
}

async function Settings() {
  const { supabase, budget } = await requireBudget();
  const countryRate = await fetchCountryMinRate(supabase, budget.country);
  const { data } = await supabase.auth.getUser();
  return (
    <>
      <BudgetForm budgetId={budget.id} name={budget.name} periodStartDay={budget.period_start_day} />
      <Link href="/settings/categories" className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5 hover:border-primary">
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">Kategoriler</span>
          <span className="text-xs text-muted">Gider ve gelir kategorileri, alt kategoriler: ekle, düzenle, sırala, sil</span>
        </span>
        <span aria-hidden className="text-primary">›</span>
      </Link>
      <MinRateForm budgetId={budget.id} current={budget.min_payment_rate} countryRate={countryRate} />
      <section className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">Hesap</h2>
        <p className="text-sm text-muted">{data.user?.email}</p>
        <div className="md:hidden">
          <SignOutButton />
        </div>
      </section>
    </>
  );
}
