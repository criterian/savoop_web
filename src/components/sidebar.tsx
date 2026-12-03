import Link from "next/link";

import { Logo } from "@/components/logo";

/** Menü üç grup: genel görünümler, hareketler (para hareket ettiren kayıtlar) ve tanımlar */
const groups: { title: string | null; items: { label: string; href: string }[] }[] = [
  { title: null, items: [
    { label: "Özet", href: "/" },
    { label: "İşlemler", href: "/transactions" },
    { label: "Projeksiyon", href: "/projection" },
    { label: "Tahmini bütçe", href: "/budget" },
  ] },
  { title: "Hareketler", items: [
    { label: "Hesap hareketleri", href: "/spending" },
    { label: "Taksitler", href: "/installments" },
    { label: "Transfer / ödeme", href: "/transfer" },
    { label: "Borç / alacak", href: "/debts" },
    { label: "Planlı / muhtemel", href: "/planned" },
  ] },
  { title: "Tanımlar", items: [
    { label: "Hesaplar", href: "/accounts" },
    { label: "Kartlar", href: "/cards" },
    { label: "Gelir tanımları", href: "/income" },
    { label: "Gider tanımları", href: "/recurring" },
    { label: "Krediler", href: "/loans" },
    { label: "Birikim ve varlıklar", href: "/wealth" },
  ] },
];

export function Sidebar({ active }: { active: string }) {
  return (
    <aside className="flex w-full flex-col gap-6 border-line bg-surface p-5 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-r md:py-7">
      <Link href="/" aria-label="Savoop, özet" className="self-start">
        <Logo className="h-8 w-auto text-ink" />
      </Link>
      <nav aria-label="Ana menü" className="flex gap-1 overflow-x-auto md:flex-col md:gap-4 md:overflow-visible">
        {groups.map((g) => (
          <div key={g.title ?? "genel"} className="flex shrink-0 gap-1 md:flex-col">
            {g.title ? (
              <span className="hidden px-3 pb-0.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted md:block">{g.title}</span>
            ) : null}
            {g.items.map((n) => (
              <a
                key={n.href}
                href={n.href}
                aria-current={n.href === active ? "page" : undefined}
                className={`flex min-h-10 shrink-0 items-center rounded-lg px-3 text-sm ${
                  n.href === active ? "bg-primary-soft font-semibold text-primary-strong" : "text-muted hover:bg-surface-alt"
                }`}
              >
                {n.label}
              </a>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
