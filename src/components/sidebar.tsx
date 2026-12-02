import Link from "next/link";

import { Logo } from "@/components/logo";
import { SignOutButton } from "@/components/sign-out-button";
import { ThemeToggle } from "@/components/theme-toggle";

const nav = [
  { label: "Özet", href: "/" },
  { label: "Projeksiyon", href: "/projection" },
  { label: "Hesaplar", href: "/accounts" },
  { label: "Transfer / ödeme", href: "/transfer" },
  { label: "Krediler", href: "/loans" },
  { label: "Borç / alacak", href: "/debts" },
  { label: "Birikim ve varlıklar", href: "/wealth" },
  { label: "Harcamalar", href: "/spending" },
  { label: "Kartlar", href: "/cards" },
  { label: "Taksitler", href: "/installments" },
  { label: "Gelir ve ödemeler", href: "/recurring" },
  { label: "Abonelik ve faturalar", href: "/bills" },
  { label: "Planlı / muhtemel", href: "/planned" },
  { label: "Tahmini bütçe", href: "/budget" },
  { label: "Ayarlar", href: "/settings" },
];

export function Sidebar({ active }: { active: string }) {
  return (
    <aside className="flex w-full flex-col gap-6 border-line bg-surface p-5 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-r md:py-7">
      <Link href="/" aria-label="Savoop, özet" className="self-start">
        <Logo className="h-8 w-auto text-ink" />
      </Link>
      <nav aria-label="Ana menü" className="flex gap-1 overflow-x-auto md:flex-col">
        {nav.map((n) =>
          n.href ? (
            <a
              key={n.label}
              href={n.href}
              aria-current={n.href === active ? "page" : undefined}
              className={`flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm ${
                n.href === active ? "bg-primary-soft font-semibold text-primary-strong" : "text-muted hover:bg-surface-alt"
              }`}
            >
              {n.label}
            </a>
          ) : (
            <span key={n.label} className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm text-muted/60" title="Yakında">
              {n.label}
            </span>
          ),
        )}
      </nav>
      <div className="mt-auto hidden flex-col gap-3 md:flex">
        <ThemeToggle compact />
        <SignOutButton />
      </div>
    </aside>
  );
}
