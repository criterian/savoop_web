import type { Metadata } from "next";
import type { ReactNode } from "react";

import { ActionForm, Submit } from "@/components/action-form";
import { Card, inputClass, PageHeader } from "@/components/ui";
import { requireAdmin, rpc, type Settings } from "@/lib/admin";
import { fmt } from "@/lib/format";

import { setCountry, updateConfig } from "../../actions";

export const metadata: Metadata = { title: "Ayarlar" };

const countryNames = new Intl.DisplayNames(["tr"], { type: "region" });

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export default async function SettingsPage() {
  const { role } = await requireAdmin();
  const owner = role === "owner";
  const s = await rpc<Settings>("admin_settings");
  const c = s.config;
  return (
    <>
      <PageHeader
        title="Ayarlar"
        description={owner ? "Uygulamanın tüm kullanıcılarını etkiler; her değişiklik işlem kaydına yazılır." : "Yalnızca sahip rolü değiştirebilir."}
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Uygulama" className="xl:col-span-2">
          <ActionForm action={updateConfig} className="space-y-6">
            <fieldset disabled={!owner} className="space-y-6">
              <div>
                <h3 className="mb-3 text-sm font-semibold">Yapay zekâ ile hızlı giriş</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Aylık kota (kullanıcı başına)" hint="Pro üyelerin ayda yapabileceği istek sayısı.">
                    <input name="ai_monthly_limit" type="number" min={0} max={100000} required defaultValue={c.ai_monthly_limit} className={inputClass} />
                  </Field>
                  <label className="flex items-start gap-3 rounded-xl border border-line p-3 sm:mt-6">
                    <input name="ai_quick_entry_enabled" type="checkbox" defaultChecked={c.ai_quick_entry_enabled} className="mt-0.5 size-4 accent-primary" />
                    <span>
                      <span className="block text-sm font-medium">Hızlı giriş açık</span>
                      <span className="block text-xs text-muted">Kapatınca istekler kota harcanmadan reddedilir; kullanıcı &quot;şu an çalışmadı&quot; uyarısı görür.</span>
                    </span>
                  </label>
                </div>
              </div>
              <div>
                <h3 className="mb-1 text-sm font-semibold">En düşük desteklenen sürüm</h3>
                <p className="mb-3 text-xs text-muted">
                  Bundan eski sürümü kullananlar uygulamayı açınca &quot;Güncelle&quot; ekranı görür. Boş bırakırsan kontrol yapılmaz.
                  Bu kontrol, onu içeren ilk sürümden itibaren çalışır.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="iOS sürümü">
                    <input name="min_version_ios" placeholder="ör. 1.0.2" pattern="\d+(\.\d+){0,2}" defaultValue={c.min_version_ios ?? ""} className={inputClass} />
                  </Field>
                  <Field label="Android sürümü">
                    <input name="min_version_android" placeholder="ör. 1.0.2" pattern="\d+(\.\d+){0,2}" defaultValue={c.min_version_android ?? ""} className={inputClass} />
                  </Field>
                  <Field label="App Store bağlantısı" hint="Güncelle düğmesi buraya gider.">
                    <input name="store_url_ios" type="url" placeholder="https://apps.apple.com/app/id…" defaultValue={c.store_url_ios ?? ""} className={inputClass} />
                  </Field>
                  <Field label="Google Play bağlantısı">
                    <input name="store_url_android" type="url" placeholder="https://play.google.com/store/apps/details?id=com.gacara.savoop" defaultValue={c.store_url_android ?? ""} className={inputClass} />
                  </Field>
                </div>
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted">Son değişiklik {fmt.dateTime(c.updated_at)}</span>
              {owner ? <Submit>Kaydet</Submit> : null}
            </div>
          </ActionForm>
        </Card>

        <Card title="Ülke varsayılanları">
          <p className="mb-4 text-xs text-muted">
            Kredi kartı asgari ödeme oranı. Kullanıcı kartta ya da bütçe ayarında farklı bir oran girdiyse o geçerlidir.
          </p>
          <ul className="space-y-4">
            {s.countries.map((x) => (
              <li key={x.country}>
                <ActionForm action={setCountry} className="space-y-2">
                  <input type="hidden" name="country" value={x.country} />
                  <Field label={`${countryNames.of(x.country) ?? x.country} (${x.country})`} hint={`Son değişiklik ${fmt.date(x.updated_at)}`}>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted">%</span>
                        <input name="rate" inputMode="decimal" required disabled={!owner} defaultValue={String(Math.round(Number(x.min_payment_rate) * 10000) / 100)} className={`${inputClass} pl-7`} />
                      </div>
                      {owner ? <Submit>Kaydet</Submit> : null}
                    </div>
                  </Field>
                </ActionForm>
              </li>
            ))}
          </ul>
          {owner ? (
            <ActionForm action={setCountry} className="mt-6 space-y-2 border-t border-line pt-4">
              <span className="block text-sm font-medium">Ülke ekle</span>
              <div className="flex gap-2">
                <input name="country" placeholder="DE" maxLength={2} required className={`${inputClass} w-20 uppercase`} />
                <input name="rate" placeholder="Oran %" inputMode="decimal" required className={inputClass} />
                <Submit>Ekle</Submit>
              </div>
            </ActionForm>
          ) : null}
        </Card>
      </div>
    </>
  );
}
