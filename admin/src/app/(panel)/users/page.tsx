import type { Metadata } from "next";
import Link from "next/link";

import { Badge, Card, Empty, ghostButtonClass, inputClass, PageHeader } from "@/components/ui";
import { rpc, type Paged, type UserRow } from "@/lib/admin";
import { fmt, languageNames, platformNames, roleNames } from "@/lib/format";

export const metadata: Metadata = { title: "Kullanıcılar" };

const PAGE = 50;
const filters = [
  ["all", "Tümü"],
  ["pro", "Pro"],
  ["free", "Ücretsiz"],
  ["admin", "Yönetici"],
] as const;

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? "";
  const filter = filters.some(([k]) => k === sp.filter) ? sp.filter! : "all";
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await rpc<Paged<UserRow>>("admin_users_list", {
    p_search: q || null, p_filter: filter, p_limit: PAGE, p_offset: (page - 1) * PAGE,
  });
  const pages = Math.max(1, Math.ceil(data.total / PAGE));
  const href = (p: Record<string, string | number>) => {
    const s = new URLSearchParams({ ...(q ? { q } : {}), ...(filter !== "all" ? { filter } : {}), ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) });
    return `/users${s.size ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader title="Kullanıcılar" description={`${fmt.num(data.total)} kullanıcı`} />
      <Card>
        <form className="mb-4 flex flex-wrap gap-2" role="search">
          <input name="q" defaultValue={q} placeholder="E-posta, ad ya da kullanıcı kimliği" aria-label="Ara" className={`${inputClass} max-w-sm`} />
          {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
          <button className={ghostButtonClass}>Ara</button>
          <div className="ml-auto flex gap-1">
            {filters.map(([k, label]) => (
              <Link
                key={k}
                href={`/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(k !== "all" ? { filter: k } : {}) })}`}
                aria-current={filter === k ? "page" : undefined}
                className={`rounded-full px-3 py-1.5 text-sm font-medium ${filter === k ? "bg-primary-soft text-primary-strong" : "text-muted hover:bg-surface-alt"}`}
              >
                {label}
              </Link>
            ))}
          </div>
        </form>
        {data.rows.length ? (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-5 py-2 font-medium">Kullanıcı</th>
                  <th className="px-3 py-2 font-medium">Plan</th>
                  <th className="px-3 py-2 font-medium">Kayıt</th>
                  <th className="px-3 py-2 font-medium">Son etkinlik</th>
                  <th className="px-3 py-2 font-medium">Bütçe</th>
                  <th className="px-3 py-2 font-medium">Dil</th>
                  <th className="px-5 py-2 font-medium">Cihaz</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((u) => (
                  <tr key={u.id} className="border-b border-line last:border-0 hover:bg-surface-alt/60">
                    <td className="px-5 py-3">
                      <Link href={`/users/${u.id}`} className="font-medium hover:underline">{u.email}</Link>
                      <div className="flex items-center gap-2 text-xs text-muted">
                        {u.display_name ?? "—"}
                        {u.admin_role ? <Badge tone="accent">{roleNames[u.admin_role]}</Badge> : null}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      {u.pro ? <Badge tone="primary">Pro</Badge> : <Badge>Ücretsiz</Badge>}
                      {u.pro && u.current_period_end ? <div className="mt-1 text-xs text-muted">{fmt.date(u.current_period_end)}&apos;e kadar</div> : null}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{fmt.date(u.created_at)}</td>
                    <td className="px-3 py-3 whitespace-nowrap" title={fmt.dateTime(u.last_active)}>{fmt.ago(u.last_active)}</td>
                    <td className="px-3 py-3 tabular-nums">{u.budget_count}</td>
                    <td className="px-3 py-3">{u.language ? languageNames[u.language] ?? u.language : <span className="text-muted">Cihaz</span>}</td>
                    <td className="px-5 py-3">{u.platforms.length ? u.platforms.map((p) => platformNames[p] ?? p).join(", ") : <span className="text-muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Bu aramaya uyan kullanıcı yok.</Empty>
        )}
        {pages > 1 ? (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-muted">Sayfa {page} / {pages}</span>
            <div className="flex gap-2">
              {page > 1 ? <Link href={href({ page: page - 1 })} className={ghostButtonClass}>Önceki</Link> : null}
              {page < pages ? <Link href={href({ page: page + 1 })} className={ghostButtonClass}>Sonraki</Link> : null}
            </div>
          </div>
        ) : null}
      </Card>
    </>
  );
}
