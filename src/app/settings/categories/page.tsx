import { fetchCategoryTree } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Sidebar } from "@/components/sidebar";
import { requireBudget } from "@/lib/data";

import { CategoryManager } from "./category-manager";

export const metadata: Metadata = { title: "Kategoriler · Savoop" };

export default function CategoriesPage() {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active="/settings" />
      <main className="flex min-w-0 max-w-3xl flex-1 flex-col gap-5 px-4 py-6 md:px-8 md:py-7">
        <header className="flex flex-col gap-0.5">
          <Link href="/settings" className="text-sm text-muted hover:text-ink">‹ Ayarlar</Link>
          <h1 className="font-display text-2xl font-semibold">Kategoriler</h1>
        </header>
        <Suspense fallback={<p className="text-sm text-muted">Yükleniyor…</p>}>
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
