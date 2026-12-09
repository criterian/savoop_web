"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; badge?: number };

export function Nav({ items }: { items: Item[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Panel" className="flex gap-1 overflow-x-auto md:flex-col">
      {items.map((i) => {
        const on = i.href === "/" ? path === "/" : path === i.href || path.startsWith(`${i.href}/`);
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={on ? "page" : undefined}
            className={`flex items-center justify-between gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition ${
              on ? "bg-primary-soft text-primary-strong" : "text-muted hover:bg-surface-alt hover:text-ink"
            }`}
          >
            {i.label}
            {i.badge ? <span className="rounded-full bg-accent px-1.5 text-xs font-bold text-white">{i.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
