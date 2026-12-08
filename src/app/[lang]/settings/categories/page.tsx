import { fetchCategoryTree } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AppBar } from "@/components/app-bar";
import { Sidebar } from "@/components/sidebar";
import { requireBudget } from "@/lib/data";
import { getI18n } from "@/i18n/server";

import { CategoryManager } from "./category-manager";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("categories.title")} · Savoop` };
}

export default async function CategoriesPage() {
  const { t } = await getI18n();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active="/settings" />
      <main className="flex min-w-0 max-w-3xl flex-1 flex-col gap-5 px-4 pb-10 pt-2 md:px-8 md:pt-3">
        <AppBar title={t("categories.title")} back={<Link href="/settings" className="self-start text-xs font-semibold text-primary hover:underline"><span className="inline-block rtl:rotate-180">‹</span> {t("nav.settings")}</Link>} />
        <Suspense fallback={<p className="text-sm text-muted">{t("common.loading")}</p>}>
          <Categories />
        </Suspense>
      </main>
    </div>
  );
}

async function Categories() {
  const { supabase, budget } = await requireBudget();
  const rows = await fetchCategoryTree(supabase, budget.id);
  return <CategoryManager budgetId={budget.id} rows={rows} />;
}
