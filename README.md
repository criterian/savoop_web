# Savoop

Save + Loop: düzenli birikim döngüsü. Kredi kartı, taksit, fatura, gelir, banka hesapları, krediler, kişisel borçları, yıllık ödemeleri, muhtemel harcamaları, vadeli hesap, döviz/altın ve birikim hedeflerini tek yerde toplayan; dönem sonunda ne kalacağını önceden gösteren kişisel bütçe uygulaması.

İki repo:

- **savoop_web** (bu repo): web paneli (Next.js, Tailwind) ve projenin ortak parçaları
- **[savoop_mobile](https://github.com/criterian/savoop_mobile)**: iOS ve Android uygulaması (Expo, Expo Router)

Yerelde iki repo yan yana klonlanır: `Savoop/web` ve `Savoop/mobile`.

| Klasör | İçerik |
|---|---|
| `src/` | Web uygulaması |
| `packages/core/` | İki uygulamanın ortak kodu: renk paleti, tarih kuralları, taksit bölme, veri erişimi, form doğrulama, logo. **Asıl kopya burada**; mobil repo kopyasını taşır |
| `supabase/` | Veritabanı şeması, tatil verisi, SQL testleri |
| `docs/` | Veri modeli ve iş kuralları |
| `design/` | Ekran tasarımlarının kaynak dosyaları |

## Çalıştırma

```bash
npm install && npm run dev                      # web, http://localhost:3000
cd packages/core && npm test                    # ortak kuralların testleri
```

Supabase bağlantısı için `.env.example` dosyasını `.env.local` olarak kopyalayıp kendi sunucunun adresini ve anon anahtarını gir.

### Ortak kodu güncelleme
`packages/core` içinde değişiklik yaptıktan sonra mobil kopyayı eşitle ve iki repoda da commit et:

```bash
scripts/sync-core.sh            # ../mobile/packages/core içine kopyalar
```

## Giriş ve e-posta onayı

- Giriş e-posta + şifreyle. Sunucuda e-posta onayı açık: yeni kullanıcı gelen bağlantıya tıklayınca hesabı açılır.
- Web'de onay bağlantısı `/auth/callback` adresine döner. Bunun çalışması için Coolify'daki Supabase ayarlarında `ADDITIONAL_REDIRECT_URLS` içine web adresinin `/auth/callback` yolunu ekle (geliştirmede `http://localhost:3000/auth/callback`). `SITE_URL` de web adresin olmalı.
- Mobilde kullanıcı onaydan sonra uygulamadan giriş yapar.

Veritabanı testleri: [docs/veri-modeli.md](docs/veri-modeli.md#testler)

## Renk paleti

`#0A0F14` mürekkep · `#0F3D3E` koyu teal · `#2E6F73` teal (ana renk) · `#7FB3B8` açık teal · `#EADCC8` kum · `#C6601F` turuncu (uyarı, kayan ödeme)

## Logo
Kaynak: [`design/logo/savoop-logo-source.svg`](design/logo/savoop-logo-source.svg). Metni vektöre çevrilmiş sürümler `design/logo/` altında (açık zemin, koyu zemin, yalnızca işaret). Web ve mobil bileşenler (`Logo`) geometrisini `packages/core/src/logo.ts` dosyasından okur; yazı rengi zemine göre verilir. Hepsi [`design/logo/build.mjs`](design/logo/build.mjs) ile üretilir. Uygulama simgeleri mobil repoda `assets/images/`, webde `web/src/app/icon.png`, `apple-icon.png` altındadır; zemin rengi logonun özgün zemini `#191C2D`.
