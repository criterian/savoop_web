import type { Metadata } from "next";

import { SignupChart } from "@/components/signup-chart";
import { Card, Empty, PageHeader, Stat } from "@/components/ui";
import { rpc, type Analytics } from "@/lib/admin";
import { fmt } from "@/lib/format";

export const metadata: Metadata = { title: "Kullanım" };

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export default async function AnalyticsPage() {
  const a = await rpc<Analytics>("admin_analytics");
  const f = a.funnel;
  const steps: [string, number, string][] = [
    ["Kayıt oldu", f.signed_up, "Silinmemiş tüm hesaplar"],
    ["E-postasını onayladı", f.confirmed, "Google ve Apple girişleri otomatik onaylı"],
    ["Bütçe oluşturdu ya da katıldı", f.has_budget, "Kendi bütçesi ya da ortak bütçe üyeliği"],
    ["İlk işlemini girdi", f.first_tx, "Harcama, gelir, transfer …"],
    ["10+ işlem girdi", f.ten_tx, "Uygulamayı düzenli kullanmaya başlayanlar"],
    ["Son 7 günde aktif", f.active_7d, "Giriş, uygulama açık kalma ya da işlem"],
  ];
  const today = a.dau[a.dau.length - 1]?.users ?? 0;

  return (
    <>
      <PageHeader
        title="Kullanım"
        description="Aktiflik: giriş, açık uygulamanın oturum yenilemesi ya da işlem girişi; gün başına kişi sayılır. Tutar ve işlem içeriği kullanılmaz."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Bugün aktif" value={fmt.num(today)} />
        <Stat label="Haftalık aktif" value={fmt.num(a.wau)} hint="Son 7 gün" />
        <Stat label="Aylık aktif" value={fmt.num(a.mau)} hint={f.signed_up ? `Son 30 gün · tüm kullanıcılara oranı %${pct(a.mau, f.signed_up)}` : "Son 30 gün"} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="Günlük aktif kullanıcı · son 30 gün">
          <SignupChart
            data={a.dau.map((d) => ({ day: d.day, count: d.users }))}
            unit="kişi"
            summary={`Son 30 günde günlük aktif kullanıcı; bugün ${today}`}
          />
        </Card>
        <Card title="Kullanıma geçiş">
          <ol className="space-y-3">
            {steps.map(([label, n, hint], i) => (
              <li key={label}>
                <div className="mb-1 flex justify-between gap-3 text-sm">
                  <span title={hint}>{label}</span>
                  <span className="tabular-nums text-muted">
                    {fmt.num(n)} · %{pct(n, f.signed_up)}
                    {i > 0 && steps[i - 1][1] ? <span className="text-xs"> (önceki adıma göre %{pct(n, steps[i - 1][1])})</span> : null}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-surface-alt">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${pct(n, f.signed_up)}%` }} />
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Card title="Geri dönüş · kayıt haftasına göre" className="mt-4">
        {a.retention.length ? (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="px-5 py-2 font-medium">Kayıt haftası</th>
                  <th className="px-3 py-2 font-medium">Kişi</th>
                  {a.retention[0].weeks.map((w) => (
                    <th key={w.n} className="px-2 py-2 text-center font-medium">{w.n === 0 ? "İlk hafta" : `${w.n}. hafta`}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {a.retention.map((r) => (
                  <tr key={r.week} className="border-b border-line last:border-0">
                    <td className="px-5 py-2 whitespace-nowrap">{fmt.date(`${r.week}T12:00:00Z`)}</td>
                    <td className="px-3 py-2 tabular-nums">{r.size}</td>
                    {r.weeks.map((w) => {
                      const p = pct(w.active, r.size);
                      return (
                        <td key={w.n} className="px-1 py-1 text-center tabular-nums">
                          {w.complete || w.active ? (
                            <span
                              title={`${w.active} / ${r.size} kişi${w.complete ? "" : " · hafta henüz bitmedi"}`}
                              className={`block rounded-md px-1 py-1.5 text-xs ${p >= 50 ? "bg-primary text-on-primary" : p > 0 ? "bg-primary-soft text-primary-strong" : "bg-surface-alt text-muted"} ${w.complete ? "" : "opacity-60"}`}
                            >
                              %{p}
                            </span>
                          ) : (
                            <span className="text-xs text-muted">·</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>Son 8 haftada kayıt yok.</Empty>
        )}
        <p className="mt-3 text-xs text-muted">
          N. hafta: kayıttan sonraki N. 7 günlük dilimde en az bir gün aktif olanların oranı. Soluk hücrelerde hafta henüz bitmedi.
        </p>
      </Card>
    </>
  );
}
