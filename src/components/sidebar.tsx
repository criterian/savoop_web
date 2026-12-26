import Link from "next/link";
import type { ReactNode } from "react";
import type { MessageKey } from "@savoop/core";

import { Logo } from "@/components/logo";
import { MenuDetails } from "@/components/menu-details";
import { getI18n } from "@/i18n/server";

type Item = { label: MessageKey; href: string; icon: ReactNode };
type Group = { title: MessageKey; items: Item[] };

/** 24'lük çizgi simgeler (metin rengini alır) */
const I = ({ d }: { d: ReactNode }) => (
  <svg aria-hidden viewBox="0 0 24 24" className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);
const icon = {
  home: <I d={<><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></>} />,
  list: <I d={<><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>} />,
  trend: <I d={<><path d="M4 17l5-5 4 3 7-8" /><path d="M15 7h5v5" /></>} />,
  pie: <I d={<><path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z" /><path d="M15 3.8A8.5 8.5 0 0 1 20.2 9H15z" /></>} />,
  swap: <I d={<><path d="M7 4v16M7 4 4 7M7 4l3 3" /><path d="M17 20V4M17 20l-3-3M17 20l3-3" /></>} />,
  card: <I d={<><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 15h3" /></>} />,
  transfer: <I d={<><path d="M4 8h14l-3-3M20 16H6l3 3" /></>} />,
  people: <I d={<><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><path d="M16 5.8a3 3 0 0 1 0 5.4M18 14.2a5.5 5.5 0 0 1 2.5 4.8" /></>} />,
  party: <I d={<><path d="M5 4.5h11a2 2 0 0 1 2 2v13H7a2 2 0 0 1-2-2z" /><circle cx="11.5" cy="10" r="2" /><path d="M8.3 15.5a3.3 3.3 0 0 1 6.4 0M18 8h2M18 12h2M18 16h2" /></>} />,
  calendar: <I d={<><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>} />,
  bank: <I d={<><path d="M3.5 9.5 12 4.5l8.5 5" /><path d="M5.5 10v7M10 10v7M14 10v7M18.5 10v7M3.5 20h17" /></>} />,
  income: <I d={<><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><path d="M5 19.5h14" /></>} />,
  repeat: <I d={<><path d="M17 3.5 20 6.5l-3 3" /><path d="M4 11.5v-1a4 4 0 0 1 4-4h12" /><path d="M7 20.5 4 17.5l3-3" /><path d="M20 12.5v1a4 4 0 0 1-4 4H4" /></>} />,
  loan: <I d={<><circle cx="12" cy="12" r="8.5" /><path d="M9 15l6-6" /><circle cx="9.3" cy="9.3" r=".9" /><circle cx="14.7" cy="14.7" r=".9" /></>} />,
  wealth: <I d={<><path d="M6.5 4h11l3 5-8.5 11L3.5 9z" /><path d="M3.5 9h17M12 20 9 9l3-5 3 5z" /></>} />,
  settings: <I d={<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>} />,
  menu: <I d={<><path d="M4 7h16M4 12h16M4 17h16" /></>} />,
  close: <I d={<><path d="M6 6l12 12M18 6 6 18" /></>} />,
};

/**
 * Menü üç bölüm: bütçeye bakış (görünümler), hareketler (para hareket ettiren kayıtlar) ve tanımlar
 * (hesap, kart, düzenli gelir/gider gibi bir kez kurulan kayıtlar).
 */
const groups: Group[] = [
  { title: "nav.group.overview", items: [
    { label: "nav.home", href: "/", icon: icon.home },
    { label: "nav.transactions", href: "/transactions", icon: icon.list },
    { label: "nav.projection", href: "/projection", icon: icon.trend },
    { label: "nav.budget", href: "/budget", icon: icon.pie },
  ] },
  { title: "nav.group.moves", items: [
    { label: "nav.spending", href: "/spending", icon: icon.swap },
    { label: "nav.installments", href: "/installments", icon: icon.card },
    { label: "nav.transfer", href: "/transfer", icon: icon.transfer },
    { label: "nav.debts", href: "/debts", icon: icon.people },
    { label: "nav.planned", href: "/planned", icon: icon.calendar },
  ] },
  { title: "nav.group.setup", items: [
    { label: "nav.accounts", href: "/accounts", icon: icon.bank },
    { label: "nav.cards", href: "/cards", icon: icon.card },
    { label: "nav.parties", href: "/parties", icon: icon.party },
    { label: "nav.income", href: "/income", icon: icon.income },
    { label: "nav.recurring", href: "/recurring", icon: icon.repeat },
    { label: "nav.loans", href: "/loans", icon: icon.loan },
    { label: "nav.wealth", href: "/wealth", icon: icon.wealth },
  ] },
];
const settings: Item = { label: "nav.settings", href: "/settings", icon: icon.settings };

function NavLink({ item, active, compact = false, t }: { item: Item; active: boolean; compact?: boolean; t: (k: MessageKey) => string }) {
  return (
    <a
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`group/nav flex min-h-9 items-center gap-2.5 rounded-xl px-2.5 text-sm transition ${compact ? "py-2" : ""} ${
        active ? "bg-primary-soft font-semibold text-primary-strong" : "text-muted hover:bg-surface-alt hover:text-ink"
      }`}
    >
      <span className={active ? "text-primary" : "text-muted group-hover/nav:text-ink"}>{item.icon}</span>
      <span className="truncate">{t(item.label)}</span>
    </a>
  );
}

export async function Sidebar({ active }: { active: string }) {
  const { t } = await getI18n();
  const current = [...groups.flatMap((g) => g.items), settings].find((i) => i.href === active);

  return (
    <>
      {/* Telefon: üstte logo ve menü düğmesi; menü açılınca bölümler kartlar halinde */}
      <header className="relative z-40 flex items-center justify-between gap-3 px-4 pt-3 md:hidden">
        <Link href="/" aria-label={t("nav.logoAria")}>
          <Logo className="h-7 w-auto text-ink" />
        </Link>
        <MenuDetails className="group">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">{icon.menu}</span>
            <span className="hidden group-open:inline">{icon.close}</span>
            <span>{current ? t(current.label) : t("nav.menu")}</span>
          </summary>
          <nav aria-label={t("nav.main")} className="absolute inset-x-4 top-full mt-2 flex max-h-[75vh] flex-col gap-4 overflow-y-auto rounded-3xl border border-line bg-surface p-4 shadow-xl">
            {groups.map((g) => (
              <div key={g.title} className="flex flex-col gap-1">
                <span className="px-2.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted">{t(g.title)}</span>
                <div className="grid grid-cols-2 gap-1">
                  {g.items.map((n) => <NavLink key={n.href} item={n} active={n.href === active} compact t={t} />)}
                </div>
              </div>
            ))}
            <div className="border-t border-line pt-3">
              <NavLink item={settings} active={active === settings.href} t={t} />
            </div>
          </nav>
        </MenuDetails>
      </header>

      {/* Masaüstü: sabit kenar menü */}
      <aside className="hidden w-64 shrink-0 flex-col border-e border-line bg-surface md:sticky md:top-0 md:flex md:h-screen">
        <div className="px-5 pb-4 pt-6">
          <Link href="/" aria-label={t("nav.logoAria")} className="inline-block">
            <Logo className="h-8 w-auto text-ink" />
          </Link>
        </div>
        <nav aria-label={t("nav.main")} className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 pb-4">
          {groups.map((g) => (
            <div key={g.title} className="flex flex-col gap-0.5">
              <span className="px-2.5 pb-1 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted">{t(g.title)}</span>
              {g.items.map((n) => <NavLink key={n.href} item={n} active={n.href === active} t={t} />)}
            </div>
          ))}
        </nav>
        <div className="border-t border-line p-3">
          <NavLink item={settings} active={active === settings.href} t={t} />
        </div>
      </aside>
    </>
  );
}
