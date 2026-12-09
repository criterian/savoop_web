import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Badge, Breakdown, Card, Empty, Facts, PageHeader, Stat } from "@/components/ui";
import { rpc, type SystemStatus } from "@/lib/admin";
import { cronText, fetchSourceNames, fmt, importStatusNames, jobNames, platformNames } from "@/lib/format";

export const metadata: Metadata = { title: "Sistem" };

/** Saatlik işler ve kurlar için: bundan eski olan "bayat" sayılır */
const STALE_MS = 2 * 60 * 60 * 1000;
const isStale = (v: string | null, now: number) => !v || now - new Date(v).getTime() > STALE_MS;

const monthName = (v: string) => new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" }).format(new Date(v));
const dayName = (v: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" }).format(new Date(v));

function Table({ head, children, min = 640 }: { head: string[]; children: ReactNode; min?: number }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            {head.map((h, i) => (
              <th key={h} className={`py-2 font-medium ${i === 0 ? "px-5" : i === head.length - 1 ? "px-5" : "px-3"}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const td = "px-3 py-3 align-top";
const tdFirst = "px-5 py-3 align-top";
const tdLast = "px-5 py-3 align-top";
const row = "border-b border-line last:border-0";

export default async function SystemPage() {
  const s = await rpc<SystemStatus>("admin_system");
  const now = new Date(s.checked_at).getTime();

  const jobProblems = s.jobs.filter((j) => j.active && (j.last_status !== "succeeded" || isStale(j.last_start, now)));
  const rateGroups = Object.values(
    s.rates.reduce<Record<string, { source: string; count: number; last: string; codes: string[] }>>((acc, r) => {
      const g = (acc[r.source] ??= { source: r.source, count: 0, last: r.fetched_at, codes: [] });
      g.count += 1;
      g.codes.push(r.code);
      if (r.fetched_at < g.last) g.last = r.fetched_at; // grubun en eski kaydı
      return acc;
    }, {}),
  );
  const staleRates = rateGroups.filter((g) => isStale(g.last, now));
  const fetchFails24 = s.sources.reduce((n, x) => n + x.fail_24h, 0);
  const pushTotal14 = s.push.days.reduce((n, d) => n + d.reminders + d.alerts, 0);
  const ticketErrors = Object.values(s.push.ticket_errors).reduce((n, x) => n + x, 0);
  const maxDay = Math.max(1, ...s.push.days.map((d) => d.reminders + d.alerts));

  return (
    <>
      <PageHeader title="Sistem" description={`Zamanlanmış işler, kurlar, bildirimler ve yapay zekâ kullanımı. Son kontrol ${fmt.dateTime(s.checked_at)}.`} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Zamanlanmış işler"
          value={jobProblems.length ? <span className="text-accent-text">{jobProblems.length} sorun</span> : <span className="text-ok">Sorunsuz</span>}
          hint={`${s.jobs.length} iş · son 24 saatte ${s.jobs.reduce((n, j) => n + j.failed_24h, 0)} başarısız çalışma`}
        />
        <Stat
          label="Kurlar"
          value={staleRates.length ? <span className="text-accent-text">{staleRates.length} kaynak bayat</span> : <span className="text-ok">Güncel</span>}
          hint={`Son 24 saatte ${fetchFails24} başarısız istek`}
        />
        <Stat label="Bildirim (14 gün)" value={fmt.num(pushTotal14)} hint={`${s.push.tokens} cihaz · ${s.push.users} kullanıcı`} />
        <Stat
          label={`Hızlı giriş · ${monthName(s.ai.month)}`}
          value={fmt.num(s.ai.calls)}
          hint={`${s.ai.users} kullanıcı · ${s.ai.at_limit} kişi kotada (${s.ai.limit}/ay)`}
        />
      </div>

      {/* Zamanlanmış işler */}
      <Card title="Zamanlanmış işler" className="mt-4">
        <Table head={["İş", "Zaman", "Son çalışma", "24 saat", "Son hata"]} min={760}>
          {s.jobs.map((j) => {
            const bad = j.active && (j.last_status !== "succeeded" || isStale(j.last_start, now));
            return (
              <tr key={j.jobname} className={row}>
                <td className={tdFirst}>
                  <div className="font-medium">{jobNames[j.jobname] ?? j.jobname}</div>
                  <div className="text-xs text-muted">{j.jobname}</div>
                </td>
                <td className={`${td} whitespace-nowrap`}>{cronText(j.schedule)}{j.active ? null : <> · <Badge>Kapalı</Badge></>}</td>
                <td className={`${td} whitespace-nowrap`}>
                  <Badge tone={bad ? "accent" : "ok"}>{j.last_status === "succeeded" ? "Başarılı" : j.last_status === "failed" ? "Başarısız" : j.last_status ?? "Hiç çalışmadı"}</Badge>
                  <div className="mt-1 text-xs text-muted" title={fmt.dateTime(j.last_start)}>{fmt.ago(j.last_start)}</div>
                </td>
                <td className={`${td} whitespace-nowrap tabular-nums`}>
                  {j.runs_24h} çalışma{j.failed_24h ? <span className="text-accent-text"> · {j.failed_24h} hata</span> : null}
                </td>
                <td className={`${tdLast} text-xs text-muted`}>
                  {j.last_fail_at ? (
                    <>
                      <div>{fmt.dateTime(j.last_fail_at)}</div>
                      <div className="mt-1 break-words text-ink">{j.last_fail_message}</div>
                    </>
                  ) : "—"}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>

      {/* Kurlar */}
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="Kur kaynakları">
          <Table head={["Kaynak", "24 saat", "7 gün", "Son başarılı"]} min={480}>
            {s.sources.map((x) => {
              const rate7 = x.ok_7d + x.fail_7d ? Math.round((x.ok_7d / (x.ok_7d + x.fail_7d)) * 100) : null;
              return (
                <tr key={x.source} className={row}>
                  <td className={`${tdFirst} font-medium`}>{fetchSourceNames[x.source] ?? x.source}</td>
                  <td className={`${td} tabular-nums`}>
                    {x.ok_24h} / {x.ok_24h + x.fail_24h}
                    {x.fail_24h ? <span className="text-accent-text"> · {x.fail_24h} hata</span> : null}
                  </td>
                  <td className={`${td} tabular-nums`}>{rate7 == null ? "—" : <Badge tone={rate7 >= 95 ? "ok" : "accent"}>%{rate7}</Badge>}</td>
                  <td className={`${tdLast} whitespace-nowrap`} title={fmt.dateTime(x.last_ok)}>
                    <span className={isStale(x.last_ok, now) ? "text-accent-text" : undefined}>{fmt.ago(x.last_ok)}</span>
                  </td>
                </tr>
              );
            })}
          </Table>
        </Card>
        <Card title="Kayıtlı kurlar">
          <Table head={["Kaynak", "Kur", "Son güncelleme"]} min={420}>
            {rateGroups.map((g) => (
              <tr key={g.source} className={row}>
                <td className={`${tdFirst} font-medium`}>{g.source}</td>
                <td className={`${td} text-xs text-muted`}>{g.count} kur · {g.codes.slice(0, 8).join(", ")}{g.codes.length > 8 ? "…" : ""}</td>
                <td className={`${tdLast} whitespace-nowrap`} title={fmt.dateTime(g.last)}>
                  {isStale(g.last, now) ? <Badge tone="accent">Bayat · {fmt.ago(g.last)}</Badge> : <Badge tone="ok">{fmt.ago(g.last)}</Badge>}
                </td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>

      <Card title="Son başarısız kur istekleri" className="mt-4">
        {s.fetch_errors.length ? (
          <Table head={["Zaman", "Kaynak", "Neden"]} min={560}>
            {s.fetch_errors.map((e) => (
              <tr key={`${e.source}-${e.created_at}`} className={row}>
                <td className={`${tdFirst} whitespace-nowrap`}>{fmt.dateTime(e.created_at)}</td>
                <td className={td}>{fetchSourceNames[e.source] ?? e.source}</td>
                <td className={`${tdLast} text-xs`}>{e.reason}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>Son 7 günde başarısız istek yok.</Empty>
        )}
        <p className="mt-3 text-xs text-muted">Hata metinleri yaklaşık 6 saat saklanır; daha eski isteklerde yalnızca başarısız olduğu bilinir.</p>
      </Card>

      {/* Bildirimler */}
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Son 14 günde gönderilen bildirimler" className="xl:col-span-2">
          {pushTotal14 ? (
            <ul className="space-y-1.5">
              {s.push.days.map((d) => (
                <li key={d.day} className="grid grid-cols-[4.5rem_1fr_4rem] items-center gap-3 text-sm">
                  <span className="text-muted">{dayName(d.day)}</span>
                  <div className="flex h-2 gap-0.5 rounded-full bg-surface-alt">
                    {d.reminders ? <div className="h-2 rounded-full bg-primary" style={{ width: `${(d.reminders / maxDay) * 100}%` }} /> : null}
                    {d.alerts ? <div className="h-2 rounded-full bg-accent" style={{ width: `${(d.alerts / maxDay) * 100}%` }} /> : null}
                  </div>
                  <span className="text-right tabular-nums text-muted">{d.reminders + d.alerts}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Son 14 günde bildirim gönderilmedi.</Empty>
          )}
          <div className="mt-4 flex gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" /> Ödeme hatırlatması</span>
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-accent" /> Kur alarmı</span>
          </div>
        </Card>
        <Card title="Cihazlar">
          <Breakdown data={s.push.by_platform} names={platformNames} />
          <ul className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
            {[
              ["Kayıtlı cihaz", fmt.num(s.push.tokens)] as const,
              ["60 gündür görülmeyen", s.push.stale_tokens ? <span className="text-accent-text">{s.push.stale_tokens}</span> : "0"] as const,
              ["Expo yanıtı (son 6 saat)", ticketErrors ? `${s.push.tickets_ok} başarılı · ${ticketErrors} hata` : s.push.tickets_ok ? `${s.push.tickets_ok} başarılı` : "Gönderim yok"] as const,
              ...Object.entries(s.push.ticket_errors).map(([k, n]) => [k === "DeviceNotRegistered" ? "Geçersiz cihaz" : k, <span key={k} className="text-accent-text">{n}</span>] as const),
            ].map(([k, v]) => (
              <li key={k} className="flex justify-between gap-3">
                <span className="text-muted">{k}</span>
                <span className="text-right tabular-nums">{v}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Yapay zekâ ve ekstre */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Yapay zekâ ile hızlı giriş">
          <Facts
            items={[
              ["Aylık kota", `Kullanıcı başına ${s.ai.limit} istek`],
              ...s.ai.months.map((m): [string, ReactNode] => [monthName(m.month), `${fmt.num(m.calls)} istek · ${m.users} kullanıcı`]),
            ]}
          />
          <h3 className="mt-5 mb-2 text-xs font-semibold text-muted">Bu ay en çok kullananlar</h3>
          {s.ai.top.length ? (
            <ul className="space-y-2 text-sm">
              {s.ai.top.map((u) => (
                <li key={u.user_id} className="flex items-center justify-between gap-3">
                  <Link href={`/users/${u.user_id}`} className="truncate hover:underline">{u.email ?? u.user_id}</Link>
                  <span className="tabular-nums">
                    {u.calls}
                    {u.calls >= s.ai.limit ? <> <Badge tone="accent">Kotada</Badge></> : <span className="text-muted"> / {s.ai.limit}</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Bu ay kullanılmadı.</Empty>
          )}
          <p className="mt-4 text-xs text-muted">Token sayısı kaydedilmediği için maliyet hesaplanamıyor.</p>
        </Card>
        <Card title="Ekstre içe aktarma · son 30 gün">
          {Object.keys(s.imports.by_status).length ? (
            <Breakdown data={s.imports.by_status} names={importStatusNames} />
          ) : (
            <Empty>Son 30 günde ekstre yüklenmedi.</Empty>
          )}
          {s.imports.stuck ? (
            <p className="mt-4 text-sm text-accent-text">{s.imports.stuck} içe aktarma 1 saatten uzun süredir bekliyor.</p>
          ) : null}
          <h3 className="mt-5 mb-2 text-xs font-semibold text-muted">Son hatalar</h3>
          {s.imports.failed.length ? (
            <ul className="space-y-3 text-sm">
              {s.imports.failed.map((f) => (
                <li key={f.id}>
                  <div className="flex justify-between gap-3 text-xs text-muted">
                    <span>{fmt.dateTime(f.created_at)} · {f.file_type ?? "—"}</span>
                    {f.user_id ? <Link href={`/users/${f.user_id}`} className="truncate hover:underline">{f.email ?? f.user_id}</Link> : null}
                  </div>
                  <div className="mt-0.5 break-words">{f.error ?? "Hata metni yok"}</div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Hatalı içe aktarma yok.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}
