import type { ReactNode } from "react";
import { Suspense } from "react";

import { QuickAddFab } from "@/components/quick-add-fab";
import { Sidebar } from "@/components/sidebar";

/** Kenar menü + başlık + veri bekleyen içerik */
export function PageShell({ active, title, eyebrow, children }: { active: string; title: string; eyebrow?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active={active} />
      <main className="flex min-w-0 max-w-3xl flex-1 flex-col gap-5 px-4 pb-28 pt-6 md:px-8 md:pb-28 md:pt-7">
        <header className="flex flex-col gap-0.5">
          {eyebrow ? <span className="text-sm text-muted">{eyebrow}</span> : null}
          <h1 className="font-display text-2xl font-semibold">{title}</h1>
        </header>
        <Suspense fallback={<p className="text-sm text-muted">Yükleniyor…</p>}>{children}</Suspense>
      </main>
      {active === "/settings" ? null : <QuickAddFab />}
    </div>
  );
}
