import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm, Submit } from "@/components/action-form";
import { Badge, Card, Empty, ghostButtonClass, inputClass, PageHeader } from "@/components/ui";
import { rpc, type Feedback, type Paged } from "@/lib/admin";
import { feedbackKindNames, feedbackStatusNames, fmt, languageNames, platformNames } from "@/lib/format";

import { updateFeedback } from "../../actions";

export const metadata: Metadata = { title: "Geri bildirim" };

const PAGE = 30;
const statuses = ["new", "in_progress", "done", "wont_fix"] as const;
const kinds = ["bug", "idea", "other"] as const;

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const status = statuses.find((s) => s === sp.status) ?? null;
  const kind = kinds.find((k) => k === sp.kind) ?? null;
  const page = Math.max(1, Number(sp.page) || 1);
  const data = await rpc<Paged<Feedback> & { counts: Record<string, number> }>("admin_feedback_list", {
    p_status: status, p_kind: kind, p_limit: PAGE, p_offset: (page - 1) * PAGE,
  });
  const pages = Math.max(1, Math.ceil(data.total / PAGE));
  const href = (p: { status?: string | null; kind?: string | null; page?: number }) => {
    const s = new URLSearchParams();
    const st = "status" in p ? p.status : status;
    const kd = "kind" in p ? p.kind : kind;
    if (st) s.set("status", st);
    if (kd) s.set("kind", kd);
    if (p.page && p.page > 1) s.set("page", String(p.page));
    return `/feedback${s.size ? `?${s}` : ""}`;
  };
  const chip = (on: boolean) =>
    `rounded-full px-3 py-1.5 text-sm font-medium ${on ? "bg-primary-soft text-primary-strong" : "text-muted hover:bg-surface-alt"}`;

  return (
    <>
      <PageHeader title="Geri bildirim" description="Kullanıcıların uygulamadaki Ayarlar › Geri bildirim gönder bölümünden yazdıkları." />
      <div className="mb-4 flex flex-wrap items-center gap-1">
        <Link href={href({ status: null })} className={chip(!status)}>Tümü</Link>
        {statuses.map((s) => (
          <Link key={s} href={href({ status: s })} className={chip(status === s)}>
            {feedbackStatusNames[s]} <span className="tabular-nums opacity-70">{data.counts[s] ?? 0}</span>
          </Link>
        ))}
        <span className="mx-2 h-5 w-px bg-line" aria-hidden />
        <Link href={href({ kind: null })} className={chip(!kind)}>Her tür</Link>
        {kinds.map((k) => (
          <Link key={k} href={href({ kind: k })} className={chip(kind === k)}>{feedbackKindNames[k]}</Link>
        ))}
      </div>

      {data.rows.length ? (
        <div className="space-y-3">
          {data.rows.map((f) => (
            <Card key={f.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge tone={f.kind === "bug" ? "accent" : f.kind === "idea" ? "primary" : "neutral"}>{feedbackKindNames[f.kind]}</Badge>
                  <Badge tone={f.status === "new" ? "accent" : f.status === "done" ? "ok" : "neutral"}>{feedbackStatusNames[f.status]}</Badge>
                  {f.user_id ? (
                    <Link href={`/users/${f.user_id}`} className="font-medium hover:underline">{f.email ?? f.user_id}</Link>
                  ) : (
                    <span className="text-muted">Silinmiş hesap</span>
                  )}
                </div>
                <span className="text-sm text-muted" title={fmt.dateTime(f.created_at)}>{fmt.ago(f.created_at)}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed">{f.message}</p>
              <p className="mt-3 text-xs text-muted">
                {[
                  f.platform && platformNames[f.platform],
                  f.os_version && `Sürüm ${f.os_version}`,
                  f.device,
                  f.app_version && `Uygulama ${f.app_version}`,
                  f.locale && (languageNames[f.locale.slice(0, 2)] ?? f.locale),
                ].filter(Boolean).join(" · ") || "Cihaz bilgisi yok"}
              </p>
              <ActionForm action={updateFeedback} className="mt-4 flex flex-wrap items-start gap-2 border-t border-line pt-4">
                <input type="hidden" name="id" value={f.id} />
                <select name="status" defaultValue={f.status} aria-label="Durum" className={`${inputClass} w-auto`}>
                  {statuses.map((s) => <option key={s} value={s}>{feedbackStatusNames[s]}</option>)}
                </select>
                <input name="note" defaultValue={f.admin_note ?? ""} placeholder="İç not (kullanıcı görmez)" maxLength={1000}
                  aria-label="İç not" className={`${inputClass} min-w-56 flex-1`} />
                <Submit className={ghostButtonClass}>Kaydet</Submit>
              </ActionForm>
            </Card>
          ))}
        </div>
      ) : (
        <Empty>{status || kind ? "Bu filtreye uyan geri bildirim yok." : "Henüz geri bildirim gelmedi."}</Empty>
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
    </>
  );
}
