import type { Metadata } from "next";

import { PushComposer } from "@/components/push-composer";
import { Badge, Breakdown, Card, Empty, ghostButtonClass, inputClass, PageHeader } from "@/components/ui";
import { requireAdmin, rpc, type PushAudience, type PushCampaign } from "@/lib/admin";
import { fmt, languageNames, locales, planNames, platformNames } from "@/lib/format";

export const metadata: Metadata = { title: "Toplu bildirim" };

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

export default async function PushPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { role } = await requireAdmin();
  const sp = await searchParams;
  const filters = {
    languages: list(sp.lang).filter((l) => (locales as readonly string[]).includes(l)),
    plan: ["pro", "free"].includes(String(sp.plan)) ? String(sp.plan) : "all",
    platforms: list(sp.platform).filter((p) => p === "ios" || p === "android"),
  };
  const [audience, campaigns] = await Promise.all([
    rpc<PushAudience>("admin_push_audience", { p_languages: filters.languages, p_plan: filters.plan, p_platforms: filters.platforms }),
    rpc<PushCampaign[]>("admin_push_campaigns", { p_limit: 30 }),
  ]);

  return (
    <>
      <PageHeader
        title="Toplu bildirim"
        description="Bildirim izni veren cihazlara anlık bildirim gönderir. Önce kendine deneme gönder, sonra aynı metinle herkese gönder."
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Hedef" className="xl:col-span-1">
          <form method="get" className="space-y-4">
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Dil <span className="font-normal text-muted">(hiçbiri: hepsi)</span></legend>
              <div className="grid grid-cols-2 gap-1.5">
                {locales.map((l) => (
                  <label key={l} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="lang" value={l} defaultChecked={filters.languages.includes(l)} className="size-4 accent-primary" />
                    {languageNames[l] ?? l}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Plan</span>
              <select name="plan" defaultValue={filters.plan} className={inputClass}>
                {Object.entries(planNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Platform <span className="font-normal text-muted">(hiçbiri: hepsi)</span></legend>
              <div className="flex gap-4">
                {(["ios", "android"] as const).map((p) => (
                  <label key={p} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="platform" value={p} defaultChecked={filters.platforms.includes(p)} className="size-4 accent-primary" />
                    {platformNames[p]}
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit" className={`${ghostButtonClass} w-full`}>Hedefi güncelle</button>
          </form>
          <div className="mt-5 border-t border-line pt-4">
            <div className="mb-3 text-sm">
              <span className="font-display text-2xl font-bold tabular-nums">{fmt.num(audience.users)}</span> kişi ·{" "}
              <span className="tabular-nums">{fmt.num(audience.tokens)}</span> cihaz
            </div>
            <Breakdown data={audience.by_language} names={languageNames} />
          </div>
        </Card>

        <Card title="Mesaj" className="xl:col-span-2">
          {role === "owner" ? (
            <PushComposer key={JSON.stringify(filters)} filters={filters} tokens={audience.tokens} users={audience.users} />
          ) : (
            <Empty>Toplu bildirimi yalnızca sahip rolü gönderebilir.</Empty>
          )}
        </Card>
      </div>

      <Card title="Son gönderimler" className="mt-4">
        {campaigns.length ? (
          <ul className="divide-y divide-line">
            {campaigns.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {c.test ? <Badge>Deneme</Badge> : <Badge tone="primary">Toplu</Badge>}
                    <span className="font-medium">{c.title.tr ?? c.title.en}</span>
                  </div>
                  <p className="mt-1 text-muted">{c.body.tr ?? c.body.en}</p>
                  <p className="mt-1 text-xs text-muted">
                    {fmt.dateTime(c.created_at)} · {c.admin_email ?? "—"} · {planNames[c.filters.plan]}
                    {c.filters.languages.length ? ` · ${c.filters.languages.map((l) => languageNames[l] ?? l).join(", ")}` : ""}
                    {c.filters.platforms.length ? ` · ${c.filters.platforms.map((p) => platformNames[p] ?? p).join(", ")}` : ""}
                  </p>
                </div>
                <div className="text-right text-xs text-muted">
                  <div className="text-sm text-ink">{c.users} kişi · {c.tokens} cihaz</div>
                  {c.answered ? (
                    <div>Expo: {c.ok} başarılı{c.errors ? <span className="text-accent-text"> · {c.errors} hata</span> : null}</div>
                  ) : (
                    <div>Expo yanıtı yok (6 saatten eski ya da bekleniyor)</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Henüz toplu bildirim gönderilmedi.</Empty>
        )}
      </Card>
    </>
  );
}
