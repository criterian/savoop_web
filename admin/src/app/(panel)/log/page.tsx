import type { Metadata } from "next";
import Link from "next/link";

import { Card, Empty, ghostButtonClass, PageHeader } from "@/components/ui";
import { requireAdmin, rpc, type AdminAction, type Paged } from "@/lib/admin";
import { actionNames, fmt } from "@/lib/format";

export const metadata: Metadata = { title: "İşlem kaydı" };

const PAGE = 100;

/** Değişen alanlar: "durum: yeni → çözüldü" */
function diff(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
    .filter((k) => !["updated_at", "user_id", "feedback_id"].includes(k));
  const show = (v: unknown) => (v == null ? "—" : typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) ? fmt.dateTime(v) : String(v));
  return keys
    .filter((k) => JSON.stringify(before?.[k] ?? null) !== JSON.stringify(after?.[k] ?? null))
    .map((k) => `${k}: ${show(before?.[k])} → ${show(after?.[k])}`);
}

export default async function LogPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin("owner");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const data = await rpc<Paged<AdminAction>>("admin_actions_list", { p_limit: PAGE, p_offset: (page - 1) * PAGE });
  const pages = Math.max(1, Math.ceil(data.total / PAGE));
  return (
    <>
      <PageHeader title="İşlem kaydı" description="Panelden yapılan her değişiklik burada. Kayıtlar düzenlenemez ve silinemez." />
      <Card>
        {data.rows.length ? (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-5 py-2 font-medium">Zaman</th>
                  <th className="px-3 py-2 font-medium">Yönetici</th>
                  <th className="px-3 py-2 font-medium">İşlem</th>
                  <th className="px-3 py-2 font-medium">Kullanıcı</th>
                  <th className="px-5 py-2 font-medium">Değişiklik</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((a) => (
                  <tr key={a.id} className="border-b border-line align-top last:border-0">
                    <td className="px-5 py-3 whitespace-nowrap">{fmt.dateTime(a.created_at)}</td>
                    <td className="px-3 py-3">{a.admin_email ?? "—"}</td>
                    <td className="px-3 py-3 font-medium">{actionNames[a.action] ?? a.action}</td>
                    <td className="px-3 py-3">
                      {a.target_user ? <Link href={`/users/${a.target_user}`} className="hover:underline">{a.target_email ?? a.target_user}</Link> : "—"}
                    </td>
                    <td className="px-5 py-3 text-xs text-muted">
                      {diff(a.before, a.after).map((l) => <div key={l}>{l}</div>)}
                      {a.note ? <div className="mt-1 text-ink">Not: {a.note}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Henüz işlem yapılmadı.</Empty>
        )}
        {pages > 1 ? (
          <div className="mt-4 flex items-center justify-between text-sm">
            <span className="text-muted">Sayfa {page} / {pages}</span>
            <div className="flex gap-2">
              {page > 1 ? <Link href={`/log?page=${page - 1}`} className={ghostButtonClass}>Önceki</Link> : null}
              {page < pages ? <Link href={`/log?page=${page + 1}`} className={ghostButtonClass}>Sonraki</Link> : null}
            </div>
          </div>
        ) : null}
      </Card>
    </>
  );
}
