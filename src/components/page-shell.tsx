import type { ReactNode } from "react";
import { Suspense } from "react";

import { AnnouncementBar } from "@/components/announcement-bar";
import { AppBar } from "@/components/app-bar";
import { QuickAddFab } from "@/components/quick-add-fab";
import { Sidebar } from "@/components/sidebar";
import { getI18n } from "@/i18n/server";

/** Kenar menü + üst çubuk (başlık, hesap menüsü) + veri bekleyen içerik */
export async function PageShell({ active, title, eyebrow, children }: { active: string; title: string; eyebrow?: string; children: ReactNode }) {
  const { t } = await getI18n();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active={active} />
      <main className="flex min-w-0 max-w-3xl flex-1 flex-col gap-5 px-4 pb-28 pt-2 md:px-8 md:pb-28 md:pt-3">
        <AppBar title={title} eyebrow={eyebrow} />
        <AnnouncementBar />
        <Suspense fallback={<p className="text-sm text-muted">{t("common.loading")}</p>}>{children}</Suspense>
      </main>
      {active === "/settings" ? null : <QuickAddFab />}
    </div>
  );
}
