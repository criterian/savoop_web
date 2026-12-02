import { Suspense, type ReactNode } from "react";

import { AccountMenu } from "@/components/account-menu";
import { AppBarFrame } from "@/components/app-bar-frame";
import { getAccount } from "@/lib/account";

/**
 * Sayfanın üst çubuğu: solda bağlam ve başlık, sağda hesap menüsü (ayarlar, üyelik, tema, çıkış).
 * Kaydırınca yapışık kalır ve buzlu zemin alır.
 */
export function AppBar({ title, eyebrow, back }: { title: ReactNode; eyebrow?: ReactNode; back?: ReactNode }) {
  return (
    <AppBarFrame>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {back}
        {eyebrow ? (
          <span className="flex min-w-0 items-center gap-2 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-muted">
            <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent" />
            <span className="truncate">{eyebrow}</span>
          </span>
        ) : null}
        <h1 className="truncate font-display text-2xl font-bold tracking-tight md:text-[1.75rem] md:leading-9">{title}</h1>
      </div>
      <Suspense fallback={<span aria-hidden className="size-11 shrink-0 rounded-full bg-surface-alt" />}>
        <AccountSlot />
      </Suspense>
    </AppBarFrame>
  );
}

async function AccountSlot() {
  const a = await getAccount();
  return <AccountMenu email={a.email} name={a.name} initials={a.initials} isPro={a.isPro} />;
}
