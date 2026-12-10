import Link from "next/link";

export interface DefTab {
  href: string;
  label: string;
  count?: number;
  active: boolean;
}

/** Tanım ekranlarında tanımlar ile ilgili hareketleri ayıran sekmeler (adresteki ?g= ile) */
export function DefTabs({ label, tabs }: { label: string; tabs: DefTab[] }) {
  return (
    <nav aria-label={label} className="-mx-1 overflow-x-auto px-1">
      <ul className="inline-flex gap-1 rounded-full border border-line bg-surface-alt p-1">
        {tabs.map((tab) => (
          <li key={tab.href}>
            <Link href={tab.href} scroll={false} aria-current={tab.active ? "page" : undefined}
              className={`flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-primary ${
                tab.active ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
              {tab.label}
              {tab.count != null ? (
                <span className={`rounded-full px-1.5 text-xs tabular-nums ${tab.active ? "bg-primary-soft text-primary-strong" : "bg-surface text-muted"}`}>{tab.count}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
