import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionForm, Submit } from "@/components/action-form";
import { Badge, Card, dangerButtonClass, Empty, Facts, inputClass, PageHeader } from "@/components/ui";
import { getSession, rpc, type UserDetail } from "@/lib/admin";
import {
  actionNames, authProviderNames, budgetRoleNames, feedbackKindNames, feedbackStatusNames, fmt, languageNames,
  platformNames, providerNames, roleNames,
} from "@/lib/format";

import { revokePro, setPro } from "../../../actions";

export const metadata: Metadata = { title: "Kullanıcı" };

const STORE = ["revenuecat", "app_store", "play", "stripe"];

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const u = await rpc<UserDetail>("admin_user", { p_id: id }).catch((e: Error) => {
    if (e.message.includes("not_found")) notFound();
    throw e;
  });
  const { role } = await getSession();
  const sub = u.subscription;
  const store = !!sub && STORE.includes(sub.provider ?? "") && u.pro;

  return (
    <>
      <div className="mb-2 text-sm"><Link href="/users" className="text-muted hover:underline">← Kullanıcılar</Link></div>
      <PageHeader title={u.email} description={u.profile?.display_name ?? undefined}>
        <div className="flex gap-2">
          {u.pro ? <Badge tone="primary">Pro</Badge> : <Badge>Ücretsiz</Badge>}
          {u.admin_role ? <Badge tone="accent">{roleNames[u.admin_role]}</Badge> : null}
        </div>
      </PageHeader>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Hesap">
          <Facts
            items={[
              ["Kayıt", fmt.dateTime(u.created_at)],
              ["E-posta onayı", u.email_confirmed_at ? fmt.date(u.email_confirmed_at) : <Badge tone="accent">Onaylanmadı</Badge>],
              ["Son giriş", fmt.dateTime(u.last_sign_in_at)],
              ["Son etkinlik", `${fmt.ago(u.last_active)} (${fmt.dateTime(u.last_active)})`],
              ["Giriş yöntemleri", u.providers.map((p) => authProviderNames[p] ?? p).join(", ") || "—"],
              ["İki adımlı doğrulama", u.mfa ? "Açık" : "Kapalı"],
              ["Dil", u.profile?.language ? languageNames[u.profile.language] ?? u.profile.language : "Cihaz dili"],
              ["Saat dilimi", u.profile?.timezone ?? "—"],
              ["Hatırlatmalar", u.reminders == null ? "Ayarlanmadı" : u.reminders ? "Açık" : "Kapalı"],
              ["Hızlı giriş (bu ay)", `${u.ai_calls_month} / ${u.ai_limit}`],
              ["Kullanıcı kimliği", <code key="id" className="text-xs">{u.id}</code>],
            ]}
          />
        </Card>

        <Card title="Üyelik">
          <Facts
            items={[
              ["Plan", u.pro ? "Pro" : "Ücretsiz"],
              ["Kaynak", sub?.provider ? providerNames[sub.provider] ?? sub.provider : "—"],
              ["Durum", sub?.status ?? "—"],
              ["Bitiş", sub?.tier === "pro" ? (sub.current_period_end ? fmt.dateTime(sub.current_period_end) : "Süresiz") : "—"],
            ]}
          />
          {role === "owner" ? (
            store ? (
              <p className="mt-4 text-sm text-muted">Bu üyeliği mağaza yönetiyor; panelden değiştirilemez.</p>
            ) : (
              <div className="mt-5 space-y-5 border-t border-line pt-5">
                <ActionForm action={setPro}>
                  <input type="hidden" name="user" value={u.id} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium">Bitiş tarihi</span>
                      <input type="date" name="until" className={inputClass} />
                      <span className="block text-xs text-muted">Boş bırakırsan süresiz olur.</span>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium">Not (işlem kaydına yazılır)</span>
                      <input name="note" placeholder="ör. beta test kullanıcısı" maxLength={300} className={inputClass} />
                    </label>
                  </div>
                  <Submit>{u.pro ? "Pro süresini güncelle" : "Pro ver"}</Submit>
                </ActionForm>
                {u.pro ? (
                  <ActionForm action={revokePro} confirm={`${u.email} kullanıcısının Pro üyeliği hemen bitecek. Emin misin?`}>
                    <input type="hidden" name="user" value={u.id} />
                    <input type="hidden" name="note" value="" />
                    <Submit className={dangerButtonClass}>Pro üyeliği geri al</Submit>
                  </ActionForm>
                ) : null}
              </div>
            )
          ) : null}
        </Card>

        <Card title={`Bütçeler (${u.budgets.length})`}>
          {u.budgets.length ? (
            <ul className="divide-y divide-line text-sm">
              {u.budgets.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="font-medium">{b.name}</span>
                  <span className="text-muted">
                    {budgetRoleNames[b.role] ?? b.role} · {b.members > 1 ? `${b.members} kişi` : "Yalnız"} · {b.country} · {b.currency}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Bütçesi yok.</Empty>
          )}
          <p className="mt-3 text-xs text-muted">Bütçe içerikleri (işlemler, hesaplar, tutarlar) gizlilik gereği panelde gösterilmez.</p>
        </Card>

        <Card title="Cihazlar">
          {u.devices.length ? (
            <ul className="divide-y divide-line text-sm">
              {u.devices.map((d, i) => (
                <li key={i} className="flex justify-between gap-2 py-2.5">
                  <span>{platformNames[d.platform] ?? d.platform}{d.language ? ` · ${languageNames[d.language] ?? d.language}` : ""}</span>
                  <span className="text-muted">Son görülme {fmt.ago(d.last_seen_at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Bildirim için kayıtlı cihaz yok.</Empty>
          )}
        </Card>

        <Card title="Geri bildirimleri" action={u.feedback.length ? <Link href="/feedback" className="text-sm text-primary hover:underline">Tümü</Link> : null}>
          {u.feedback.length ? (
            <ul className="space-y-3 text-sm">
              {u.feedback.map((f) => (
                <li key={f.id} className="rounded-xl bg-surface-alt p-3">
                  <div className="mb-1 flex flex-wrap gap-2 text-xs text-muted">
                    <Badge tone={f.kind === "bug" ? "accent" : "primary"}>{feedbackKindNames[f.kind]}</Badge>
                    <Badge tone={f.status === "done" ? "ok" : "neutral"}>{feedbackStatusNames[f.status]}</Badge>
                    <span>{fmt.dateTime(f.created_at)}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{f.message}</p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Geri bildirim göndermemiş.</Empty>
          )}
        </Card>

        <Card title="Bu kullanıcıda yapılan işlemler">
          {u.actions.length ? (
            <ul className="divide-y divide-line text-sm">
              {u.actions.map((a) => (
                <li key={a.id} className="py-2.5">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">{actionNames[a.action] ?? a.action}</span>
                    <span className="text-muted">{fmt.dateTime(a.created_at)}</span>
                  </div>
                  <div className="text-xs text-muted">{a.admin_email}{a.note ? ` · ${a.note}` : ""}</div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Henüz işlem yok.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
