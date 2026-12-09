import type { Metadata } from "next";

import { Badge, Card, PageHeader } from "@/components/ui";
import report from "@/data/i18n-report.json";
import { languageNames } from "@/lib/format";

export const metadata: Metadata = { title: "Çeviriler" };

type Report = { keys: number; locales: Record<string, { missing: string[]; untranslated: string[] }> };

export default function TranslationsPage() {
  const r = report as Report;
  const rows = Object.entries(r.locales);
  const missingTotal = rows.reduce((n, [, v]) => n + v.missing.length, 0);
  return (
    <>
      <PageHeader
        title="Çeviriler"
        description={`Uygulamanın ${r.keys} metin anahtarı İngilizceye göre karşılaştırılır. Eksik anahtar arayüzde İngilizce görünür.`}
      />
      <p className={`mb-4 rounded-xl border p-3 text-sm ${missingTotal ? "border-accent/40 bg-accent-soft text-accent-text" : "border-line bg-ok-soft text-ok"}`}>
        {missingTotal ? `${missingTotal} eksik çeviri var.` : "Hiçbir dilde eksik çeviri yok."} Rapor, ortak paket her eşitlendiğinde
        (scripts/sync-core.sh) yenilenir; eksik anahtar ortak paketin testlerinde de hata verir.
      </p>
      <Card>
        <ul className="divide-y divide-line">
          {rows.map(([locale, v]) => (
            <li key={locale} className="py-3">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
                  <span className="font-medium">{languageNames[locale] ?? locale} <span className="text-xs text-muted">({locale})</span></span>
                  <span className="flex gap-2">
                    {v.missing.length ? <Badge tone="accent">{v.missing.length} eksik</Badge> : <Badge tone="ok">Tam</Badge>}
                    <Badge>{v.untranslated.length} İngilizceyle aynı</Badge>
                  </span>
                </summary>
                <div className="mt-3 grid gap-4 text-xs md:grid-cols-2">
                  <div>
                    <h3 className="mb-1 font-semibold text-muted">Eksik</h3>
                    {v.missing.length ? <ul className="space-y-0.5 font-mono">{v.missing.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="text-muted">Yok</p>}
                  </div>
                  <div>
                    <h3 className="mb-1 font-semibold text-muted">İngilizceyle aynı (marka, birim gibi bilinçli olanlar da listelenir)</h3>
                    {v.untranslated.length ? <ul className="space-y-0.5 font-mono">{v.untranslated.map((k) => <li key={k}>{k}</li>)}</ul> : <p className="text-muted">Yok</p>}
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
