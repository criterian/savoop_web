import type { Metadata } from "next";

import { ActionForm, Submit } from "@/components/action-form";
import { Badge, Card, dangerButtonClass, Empty, inputClass, PageHeader } from "@/components/ui";
import { requireAdmin, rpc, type Announcement, type Settings } from "@/lib/admin";
import { fmt, platformNames, toLocalInput } from "@/lib/format";

import { deleteAnnouncement, saveAnnouncement } from "../../actions";

export const metadata: Metadata = { title: "Duyurular" };

type State = "live" | "scheduled" | "ended" | "off";
const stateBadge: Record<State, [string, "ok" | "primary" | "neutral"]> = {
  live: ["Yayında", "ok"], scheduled: ["Zamanlandı", "primary"], ended: ["Süresi doldu", "neutral"], off: ["Kapalı", "neutral"],
};

function stateOf(a: Announcement, now: number): State {
  if (!a.active) return "off";
  if (new Date(a.starts_at).getTime() > now) return "scheduled";
  if (a.ends_at && new Date(a.ends_at).getTime() <= now) return "ended";
  return "live";
}

function AnnouncementForm({ a }: { a?: Announcement }) {
  return (
    <ActionForm action={saveAnnouncement} className="space-y-4">
      {a ? <input type="hidden" name="id" value={a.id} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        {(["tr", "en"] as const).map((l) => (
          <div key={l} className="space-y-2">
            <span className="block text-sm font-medium">{l === "tr" ? "Türkçe" : "İngilizce"}</span>
            <input name={`title_${l}`} maxLength={120} defaultValue={a?.title[l] ?? ""} placeholder="Başlık" className={inputClass} />
            <textarea name={`body_${l}`} maxLength={1000} rows={3} defaultValue={a?.body[l] ?? ""} placeholder="Metin (isteğe bağlı)" className={inputClass} />
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Başlangıç</span>
          <input type="datetime-local" name="starts_at" defaultValue={toLocalInput(a?.starts_at)} className={inputClass} />
          <span className="mt-1 block text-xs text-muted">Boşsa hemen</span>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Bitiş</span>
          <input type="datetime-local" name="ends_at" defaultValue={toLocalInput(a?.ends_at)} className={inputClass} />
          <span className="mt-1 block text-xs text-muted">Boşsa süresiz</span>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Görünüm</span>
          <select name="tone" defaultValue={a?.tone ?? "info"} className={inputClass}>
            <option value="info">Bilgi</option>
            <option value="warning">Uyarı</option>
          </select>
        </label>
        <fieldset>
          <legend className="mb-1 block text-sm font-medium">Platform</legend>
          <div className="flex flex-wrap gap-3 pt-2">
            {(["ios", "android", "web"] as const).map((p) => (
              <label key={p} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" name="platforms" value={p} defaultChecked={a ? a.platforms.includes(p) : true} className="size-4 accent-primary" />
                {platformNames[p]}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="active" defaultChecked={a?.active ?? true} className="size-4 accent-primary" />
          Etkin
        </label>
        <Submit>{a ? "Kaydet" : "Duyuruyu yayınla"}</Submit>
      </div>
    </ActionForm>
  );
}

export default async function AnnouncementsPage() {
  const { role } = await requireAdmin();
  const owner = role === "owner";
  const s = await rpc<Settings>("admin_settings");
  const now = new Date(s.now).getTime();
  return (
    <>
      <PageHeader
        title="Duyurular"
        description="Uygulamanın ana ekranında ve web'de üstte görünür; kullanıcı kapatınca o cihazda bir daha gösterilmez. Diğer dillerde İngilizce metin gösterilir."
      />
      {owner ? (
        <Card title="Yeni duyuru" className="mb-4">
          <AnnouncementForm />
        </Card>
      ) : null}
      <Card title="Duyurular">
        {s.announcements.length ? (
          <ul className="divide-y divide-line">
            {s.announcements.map((a) => {
              const [label, tone] = stateBadge[stateOf(a, now)];
              return (
                <li key={a.id} className="py-4">
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge tone={tone}>{label}</Badge>
                    {a.tone === "warning" ? <Badge tone="accent">Uyarı</Badge> : null}
                    <span>{a.platforms.map((p) => platformNames[p] ?? p).join(", ")}</span>
                    <span>· {fmt.dateTime(a.starts_at)}{a.ends_at ? ` → ${fmt.dateTime(a.ends_at)}` : " · süresiz"}</span>
                  </div>
                  {owner ? (
                    <details>
                      <summary className="cursor-pointer font-medium">{a.title.tr ?? a.title.en ?? Object.values(a.title)[0]}</summary>
                      <div className="mt-4 space-y-3">
                        <AnnouncementForm a={a} />
                        <ActionForm action={deleteAnnouncement} confirm="Duyuru silinecek. Emin misin?">
                          <input type="hidden" name="id" value={a.id} />
                          <Submit className={dangerButtonClass} pendingText="Siliniyor…">Sil</Submit>
                        </ActionForm>
                      </div>
                    </details>
                  ) : (
                    <>
                      <div className="font-medium">{a.title.tr ?? a.title.en}</div>
                      {a.body.tr ?? a.body.en ? <p className="mt-1 text-sm text-muted">{a.body.tr ?? a.body.en}</p> : null}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>Henüz duyuru yok.</Empty>
        )}
      </Card>
    </>
  );
}
