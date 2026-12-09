import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm, Submit } from "@/components/action-form";
import { Badge, Card, dangerButtonClass, Empty, ghostButtonClass, inputClass, PageHeader } from "@/components/ui";
import { requireAdmin, rpc, type Holiday, type Settings } from "@/lib/admin";
import { holidayKindNames } from "@/lib/format";

import { deleteHoliday, saveHoliday } from "../../actions";

export const metadata: Metadata = { title: "Resmî tatiller" };

const dayText = (v: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(new Date(`${v}T00:00:00Z`));

function HolidayFields({ h, country }: { h?: Holiday; country: string }) {
  return (
    <>
      <input type="hidden" name="country" value={country} />
      {h ? <input type="hidden" name="old_day" value={h.day} /> : null}
      <div className="grid gap-2 sm:grid-cols-[10rem_1fr_11rem_auto]">
        <input type="date" name="day" required defaultValue={h?.day} className={inputClass} aria-label="Tarih" />
        <input name="name" required maxLength={120} defaultValue={h?.name} placeholder="Tatilin adı" className={inputClass} aria-label="Ad" />
        <select name="kind" defaultValue={h?.kind ?? "full"} className={inputClass} aria-label="Tür">
          <option value="full">{holidayKindNames.full}</option>
          <option value="half">{holidayKindNames.half}</option>
        </select>
        <Submit>{h ? "Kaydet" : "Ekle"}</Submit>
      </div>
    </>
  );
}

export default async function HolidaysPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { role } = await requireAdmin();
  const owner = role === "owner";
  const sp = await searchParams;
  const s = await rpc<Settings>("admin_settings");
  const countries = [...new Set([...s.countries.map((c) => c.country), ...s.holidays.map((h) => h.country)])].sort();
  const country = countries.includes(sp.country ?? "") ? sp.country! : (countries[0] ?? "TR");
  const years = [...new Set(s.holidays.filter((h) => h.country === country).map((h) => Number(h.day.slice(0, 4))))];
  const thisYear = Number(s.now.slice(0, 4));
  for (const y of [thisYear, thisYear + 1]) if (!years.includes(y)) years.push(y);
  years.sort();
  const year = years.includes(Number(sp.year)) ? Number(sp.year) : thisYear;
  const list = s.holidays.filter((h) => h.country === country && h.day.startsWith(String(year)));
  const nextYearEmpty = !s.holidays.some((h) => h.country === country && h.day.startsWith(String(thisYear + 1)));

  return (
    <>
      <PageHeader
        title="Resmî tatiller"
        description="Tam gün tatiller ve hafta sonları kart ve kredi ödeme günlerini sonraki iş gününe kaydırır; arife kaydırmaz."
      >
        <div className="flex flex-wrap gap-2">
          {countries.length > 1
            ? countries.map((c) => (
                <Link key={c} href={`/holidays?country=${c}&year=${year}`} className={ghostButtonClass} aria-current={c === country ? "page" : undefined}>
                  {c}
                </Link>
              ))
            : null}
          {years.map((y) => (
            <Link
              key={y}
              href={`/holidays?country=${country}&year=${y}`}
              aria-current={y === year ? "page" : undefined}
              className={`${ghostButtonClass} ${y === year ? "border-primary text-primary-strong" : ""}`}
            >
              {y}
            </Link>
          ))}
        </div>
      </PageHeader>

      {nextYearEmpty ? (
        <p className="mb-4 rounded-xl border border-accent/40 bg-accent-soft p-3 text-sm text-accent-text">
          {thisYear + 1} için {country} tatilleri henüz girilmedi. Ödeme günleri o yıl yalnızca hafta sonuna göre kayacak.
        </p>
      ) : null}

      <Card title={`${country} · ${year}`} action={<span className="text-xs text-muted">{list.length} gün</span>}>
        {list.length ? (
          <ul className="divide-y divide-line">
            {list.map((h) =>
              owner ? (
                <li key={h.day} className="py-3">
                  <ActionForm action={saveHoliday} className="space-y-2">
                    <HolidayFields h={h} country={country} />
                  </ActionForm>
                  <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted">
                    <span>{dayText(h.day)}</span>
                    <ActionForm action={deleteHoliday} confirm={`${h.name} (${h.day}) silinecek. Emin misin?`} className="">
                      <input type="hidden" name="country" value={country} />
                      <input type="hidden" name="day" value={h.day} />
                      <Submit className={`${dangerButtonClass} min-h-8 px-3 text-xs`} pendingText="Siliniyor…">Sil</Submit>
                    </ActionForm>
                  </div>
                </li>
              ) : (
                <li key={h.day} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <span className="font-medium">{h.name}</span>
                  <span className="flex items-center gap-2 text-muted">
                    {dayText(h.day)} <Badge tone={h.kind === "full" ? "primary" : "neutral"}>{holidayKindNames[h.kind]}</Badge>
                  </span>
                </li>
              ),
            )}
          </ul>
        ) : (
          <Empty>{year} için tatil girilmemiş.</Empty>
        )}
        {owner ? (
          <ActionForm action={saveHoliday} className="mt-6 space-y-2 border-t border-line pt-4">
            <span className="block text-sm font-medium">Tatil ekle</span>
            <HolidayFields country={country} />
          </ActionForm>
        ) : null}
      </Card>
      <p className="mt-3 text-xs text-muted">
        Değişiklik yeni oluşturulan ödeme tarihlerinde ve uygulamanın kart dönemi hesabında geçerli olur; daha önce oluşturulmuş
        ödeme tarihleri kendiliğinden kaymaz.
      </p>
    </>
  );
}
