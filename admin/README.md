# Savoop Yönetim (admin.savoop.com)

Kullanıcı uygulamasından ayrı bir Next.js uygulaması. Veritabanı tarafı: `../supabase/migrations/20261230000000_admin.sql`.

## Güvenlik modeli

- Servis anahtarı kullanılmaz. Panel, kullanıcının kendi oturumuyla `admin_*` veritabanı fonksiyonlarını çağırır.
- Her fonksiyon `require_admin()` ile denetler: kişi `admin_users` tablosunda mı, rolü yeterli mi,
  oturum iki adımlı doğrulamadan geçmiş mi (JWT'de `aal2`).
- Değişiklik yapan her fonksiyon `admin_actions` tablosuna yazar. Bu tablo yalnızca eklenir; güncellenemez, silinemez.
- Kullanıcıların işlemleri, tutarları, hesapları ve kartları hiçbir fonksiyondan dönmez.
- Roller: `owner` (her şey) ve `support` (kullanıcıları ve geri bildirimleri görür, geri bildirimi yanıtlar).

## Yerelde çalıştırma

```bash
cp .env.example .env.local   # kullanıcı uygulamasıyla aynı URL ve anon anahtar
npm install
npm run dev                  # http://localhost:3110
```

## İlk yönetici

Migration'dan sonra bir kez, SQL ile:

```sql
insert into admin_users (user_id, role)
select id, 'owner' from auth.users where email = '<e-posta>';
```

Sonraki yöneticiler panelin **Ekip** sayfasından eklenir.

## Coolify

1. DNS: `admin.savoop.com` için sunucuya A kaydı.
2. Yeni uygulama: aynı repo (savoop_web), **Base Directory** `/admin`, Dockerfile ile derleme.
3. Ortam değişkenleri: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (ikisi de **Build Variable**).
4. Alan adı: `https://admin.savoop.com`, port 3000.
5. Supabase Auth'da iki adımlı doğrulama (TOTP) açık olmalı; self-hosted GoTrue'da varsayılan olarak açıktır.
