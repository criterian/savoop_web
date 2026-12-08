"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

export function Avatar({ initials, isPro, size = "md" }: { initials: string; isPro: boolean; size?: "md" | "lg" }) {
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-primary font-semibold text-on-primary ring-2 ring-offset-2 ring-offset-background ${
      isPro ? "ring-accent" : "ring-primary-soft"} ${size === "lg" ? "size-16 text-2xl" : "size-9 text-sm"}`}>
      {initials}
    </span>
  );
}

export function PlanBadge({ isPro }: { isPro: boolean }) {
  const { t } = useI18n();
  return isPro ? (
    <span className="rounded-full bg-accent px-2 py-0.5 text-[0.625rem] font-bold tracking-wider text-white">PRO</span>
  ) : (
    <span className="rounded-full bg-surface-alt px-2 py-0.5 text-[0.625rem] font-bold tracking-wider text-muted">{t("account.freeBadge")}</span>
  );
}

/** Üst çubuğun sağında: avatar düğmesi, açılınca hesap, ayarlar, üyelik, tema ve çıkış */
export function AccountMenu({ email, name, initials, isPro }: { email: string | null; name: string; initials: string; isPro: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const signOut = async () => {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  const item = "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm hover:bg-surface-alt";

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={t("account.menuAria", { name })}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-2.5 rounded-full border border-line bg-surface py-1 ps-1 pe-1 shadow-sm transition hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary md:pe-3"
      >
        <Avatar initials={initials} isPro={isPro} />
        <span className="hidden max-w-36 flex-col text-start leading-tight md:flex">
          <span className="truncate text-sm font-semibold">{name}</span>
          <span className="text-xs text-muted">{isPro ? t("account.proMember") : t("account.freePlan")}</span>
        </span>
        <svg aria-hidden viewBox="0 0 16 16" className={`hidden size-4 text-muted transition-transform md:block ${open ? "rotate-180" : ""}`}>
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open ? (
        <div role="menu" aria-label={t("account.menu")} className="absolute end-0 top-full z-40 mt-2 flex w-72 flex-col gap-1 rounded-2xl border border-line bg-surface p-2 shadow-xl">
          <div className="flex items-center gap-3 px-3 py-3">
            <Avatar initials={initials} isPro={isPro} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold">{name}</span><PlanBadge isPro={isPro} /></span>
              <span className="truncate text-xs text-muted">{email}</span>
            </span>
          </div>
          {isPro ? null : (
            <Link role="menuitem" href="/settings#uyelik" onClick={() => setOpen(false)}
              className="mx-1 mb-1 flex items-center justify-between gap-3 rounded-xl bg-hero px-3 py-2.5 text-white hover:brightness-110">
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{t("account.discoverPro")}</span>
                <span className="text-xs text-hero-muted">{t("account.proPitch")}</span>
              </span>
              <span className="rounded-full bg-accent px-2.5 py-1 text-xs font-bold">{t("account.upgrade")}</span>
            </Link>
          )}
          <div className="h-px bg-line" />
          <Link role="menuitem" href="/settings" onClick={() => setOpen(false)} className={item}>
            <Icon d="M10.3 3.4a1.7 1.7 0 0 1 3.4 0 1.7 1.7 0 0 0 2.6 1.1 1.7 1.7 0 0 1 2.4 2.4 1.7 1.7 0 0 0 1.1 2.6 1.7 1.7 0 0 1 0 3.4 1.7 1.7 0 0 0-1.1 2.6 1.7 1.7 0 0 1-2.4 2.4 1.7 1.7 0 0 0-2.6 1.1 1.7 1.7 0 0 1-3.4 0 1.7 1.7 0 0 0-2.6-1.1 1.7 1.7 0 0 1-2.4-2.4 1.7 1.7 0 0 0-1.1-2.6 1.7 1.7 0 0 1 0-3.4 1.7 1.7 0 0 0 1.1-2.6 1.7 1.7 0 0 1 2.4-2.4 1.7 1.7 0 0 0 2.6-1.1ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
            {t("nav.settings")}
          </Link>
          <Link role="menuitem" href="/settings#profil" onClick={() => setOpen(false)} className={item}>
            <Icon d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0" />
            {t("account.security")}
          </Link>
          <Link role="menuitem" href="/settings#uyelik" onClick={() => setOpen(false)} className={item}>
            <Icon d="M3 8l4 3 5-6 5 6 4-3-2 11H5L3 8Z" />
            {t("account.membership")}
          </Link>
          <div className="px-3 pb-2 pt-1">
            <span className="mb-1.5 block text-xs text-muted">{t("theme.label")}</span>
            <ThemeToggle compact />
          </div>
          <div className="h-px bg-line" />
          <button role="menuitem" type="button" onClick={signOut} className={`${item} text-accent-text`}>
            <Icon d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />
            {t("account.signOut")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-[18px] shrink-0 text-muted">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
