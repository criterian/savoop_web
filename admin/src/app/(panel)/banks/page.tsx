import type { Metadata } from "next";

import { ActionForm, Submit } from "@/components/action-form";
import { Badge, Card, dangerButtonClass, Empty, ghostButtonClass, inputClass, PageHeader } from "@/components/ui";
import { bankLogoUrl, contrastRatio, requireAdmin, rpc, type AdminBank } from "@/lib/admin";

import { deleteBank, removeBankLogo, saveBank, uploadBankLogo } from "../../actions";

export const metadata: Metadata = { title: "Bankalar" };

/** Uygulamadaki rozetin aynısı: logo varsa beyaz zeminde logo, yoksa bankanın renginde baş harfler */
function Preview({ b, size = 40 }: { b: Pick<AdminBank, "initials" | "color" | "ink" | "logo_path" | "name">; size?: number }) {
  if (b.logo_path) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- depodaki küçük logo; görüntü optimizasyonu gerekmiyor
      <img src={bankLogoUrl(b.logo_path)} alt={`${b.name} logosu`} width={size} height={size}
        className="shrink-0 rounded-full border border-line bg-white object-contain p-1" style={{ width: size, height: size }} />
    );
  }
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-full font-semibold"
      style={{ width: size, height: size, backgroundColor: b.color, color: b.ink, fontSize: size * (b.initials.length > 2 ? 0.3 : 0.38) }}>
      {b.initials}
    </span>
  );
}

function BankFields({ b }: { b?: AdminBank }) {
  return (
    <>
      <input type="hidden" name="is_new" value={b ? "0" : "1"} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-xs text-muted">
          <span>Kod</span>
          {b ? <input type="hidden" name="code" value={b.code} /> : null}
          <input name={b ? undefined : "code"} required={!b} disabled={!!b} defaultValue={b?.code} pattern="[a-z0-9]{2,30}" maxLength={30}
            placeholder="ör. papara" className={inputClass} />
        </label>
        <label className="space-y-1 text-xs text-muted">
          <span>Ad</span>
          <input name="name" required maxLength={60} defaultValue={b?.name} className={inputClass} />
        </label>
        <label className="space-y-1 text-xs text-muted">
          <span>Baş harfler</span>
          <input name="initials" required maxLength={3} defaultValue={b?.initials} className={inputClass} />
        </label>
        <label className="space-y-1 text-xs text-muted">
          <span>EFT kodu (IBAN 5.–9. hane)</span>
          <input name="eft_code" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} defaultValue={b?.eft_code ?? ""} placeholder="ör. 00062" className={inputClass} />
        </label>
        <label className="space-y-1 text-xs text-muted">
          <span>Zemin rengi</span>
          <input type="color" name="color" required defaultValue={(b?.color ?? "#4C6A9A").toLowerCase()} className={`${inputClass} h-11 p-1`} />
        </label>
        <label className="space-y-1 text-xs text-muted">
          <span>Yazı rengi</span>
          <input type="color" name="ink" required defaultValue={(b?.ink ?? "#FFFFFF").toLowerCase()} className={`${inputClass} h-11 p-1`} />
        </label>
        <label className="space-y-1 text-xs text-muted">
          <span>Sıra</span>
          <input name="sort_order" inputMode="numeric" defaultValue={b?.sort_order ?? 500} className={inputClass} />
        </label>
        <label className="space-y-1 text-xs text-muted sm:col-span-2 lg:col-span-4">
          <span>Takma adlar (virgülle; hesap ya da kart adında kelime olarak geçerse bu banka seçilir)</span>
          <textarea name="aliases" rows={2} defaultValue={b?.aliases.join(", ")} placeholder="ör. garanti, bonus, miles smiles" className={inputClass} />
        </label>
      </div>
      <Submit>{b ? "Kaydet" : "Banka ekle"}</Submit>
    </>
  );
}

export default async function BanksPage() {
  const { role } = await requireAdmin();
  const owner = role === "owner";
  const banks = await rpc<AdminBank[]>("admin_banks");

  return (
    <>
      <PageHeader
        title="Bankalar"
        description="Hesap ve kart rozetleri bu katalogdan gelir. Banka seçilmemişse ad, o da yoksa IBAN'daki EFT kodu kullanılır. Logo yoksa renkli baş harfler gösterilir."
      />

      <p className="mb-4 rounded-xl border border-line bg-surface-alt p-3 text-sm text-muted">
        Logolar tescilli markadır: bankanın kendi basın ya da marka sayfasındaki dosyayı kullan, rengini ve oranını değiştirme.
        Yalnızca PNG ya da WebP (en çok 256 KB, kare ve şeffaf zemin önerilir). Değişiklik uygulamalarda bir sonraki açılışta görünür.
      </p>

      <Card title="Katalog" action={<span className="text-xs text-muted">{banks.length} banka</span>}>
        {banks.length ? (
          <ul className="divide-y divide-line">
            {banks.map((b) => {
              const ratio = contrastRatio(b.color, b.ink);
              return (
                <li key={b.code} className="py-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <Preview b={b} />
                    {b.logo_path ? <Preview b={{ ...b, logo_path: null }} size={28} /> : null}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{b.name}</div>
                      <div className="text-xs text-muted">
                        {b.code}
                        {b.eft_code ? ` · EFT ${b.eft_code}` : " · EFT kodu yok"}
                        {b.aliases.length ? ` · ${b.aliases.join(", ")}` : ""}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {b.chosen ? <Badge tone="primary">{b.chosen} hesapta seçili</Badge> : null}
                      {ratio < 3 ? <Badge tone="accent">Kontrast düşük ({ratio.toFixed(1)}:1)</Badge> : null}
                      {b.logo_path ? <Badge tone="neutral">Logo var</Badge> : null}
                    </div>
                  </div>
                  {owner ? (
                    <details className="mt-3 rounded-xl border border-line p-3">
                      <summary className="cursor-pointer text-sm font-semibold text-primary">Düzenle</summary>
                      <div className="mt-3 space-y-5">
                        <ActionForm action={saveBank}>
                          <BankFields b={b} />
                        </ActionForm>
                        <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
                          <ActionForm action={uploadBankLogo} className="flex flex-wrap items-end gap-2">
                            <input type="hidden" name="code" value={b.code} />
                            <label className="space-y-1 text-xs text-muted">
                              <span>{b.logo_path ? "Logoyu değiştir" : "Logo yükle"}</span>
                              <input type="file" name="logo" required accept="image/png,image/webp" className={`${inputClass} py-2`} />
                            </label>
                            <Submit className={ghostButtonClass} pendingText="Yükleniyor…">Yükle</Submit>
                          </ActionForm>
                          {b.logo_path ? (
                            <ActionForm action={removeBankLogo} confirm={`${b.name} logosu kaldırılacak. Emin misin?`} className="">
                              <input type="hidden" name="code" value={b.code} />
                              <Submit className={ghostButtonClass} pendingText="Kaldırılıyor…">Logoyu kaldır</Submit>
                            </ActionForm>
                          ) : null}
                          <ActionForm
                            action={deleteBank}
                            confirm={`${b.name} katalogdan silinecek${b.chosen ? `; seçili olduğu ${b.chosen} hesap otomatik tanımaya döner` : ""}. Emin misin?`}
                            className="ms-auto"
                          >
                            <input type="hidden" name="code" value={b.code} />
                            <Submit className={dangerButtonClass} pendingText="Siliniyor…">Bankayı sil</Submit>
                          </ActionForm>
                        </div>
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>Katalogda banka yok.</Empty>
        )}
      </Card>

      {owner ? (
        <Card title="Banka ekle" className="mt-4">
          <ActionForm action={saveBank}>
            <BankFields />
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
