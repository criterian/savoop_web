import { Submit } from "@/components/action-form";
import { Nav } from "@/components/nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge, ghostButtonClass } from "@/components/ui";
import { requireAdmin, rpc } from "@/lib/admin";
import { roleNames } from "@/lib/format";

import { signOut } from "../actions";

/** Panelin tüm sayfaları: yönetici + iki adımlı doğrulama şart */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, role } = await requireAdmin();
  const [newFeedback, systemAlerts] = await Promise.all([
    rpc<{ counts: Record<string, number> }>("admin_feedback_list", { p_limit: 1 })
      .then((r) => r.counts.new ?? 0)
      .catch(() => 0),
    rpc<number>("admin_system_alerts").catch(() => 0),
  ]);
  const items = [
    { href: "/", label: "Genel bakış" },
    { href: "/users", label: "Kullanıcılar" },
    { href: "/feedback", label: "Geri bildirim", badge: newFeedback },
    { href: "/analytics", label: "Kullanım" },
    { href: "/system", label: "Sistem", badge: systemAlerts },
    { href: "/push", label: "Toplu bildirim" },
    { href: "/announcements", label: "Duyurular" },
    { href: "/holidays", label: "Resmî tatiller" },
    { href: "/banks", label: "Bankalar" },
    { href: "/settings", label: "Ayarlar" },
    { href: "/translations", label: "Çeviriler" },
    ...(role === "owner"
      ? [
          { href: "/log", label: "İşlem kaydı" },
          { href: "/team", label: "Ekip" },
        ]
      : []),
  ];
  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col md:flex-row">
      <aside className="border-b border-line p-4 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-r md:border-b-0 md:p-5">
        <div className="mb-4 flex items-center gap-2 md:mb-8">
          <span className="font-display text-lg font-bold">Savoop</span>
          <Badge tone="accent">Yönetim</Badge>
        </div>
        <Nav items={items} />
        <div className="mt-4 space-y-2 border-t border-line pt-4 text-xs text-muted md:absolute md:bottom-5 md:w-50">
          <div className="truncate" title={user.email}>{user.email}</div>
          <div>{roleNames[role]}</div>
          <ThemeToggle />
          <form action={signOut}>
            <Submit className={`${ghostButtonClass} min-h-8 w-full text-xs`} pendingText="Çıkılıyor…">Çıkış yap</Submit>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}
