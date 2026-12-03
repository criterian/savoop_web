# Google ve Apple ile giriş

| | iOS | Android | Web |
|---|---|---|---|
| Google | tarayıcı penceresi | tarayıcı penceresi | yönlendirme |
| Apple | yerel Apple penceresi (kimlik belirteci) | tarayıcı penceresi | yönlendirme |

- Düğmeler yalnızca sunucuda sağlayıcı açıksa görünür (`/auth/v1/settings`); kapalıyken e-posta girişi aynen çalışır.
- Web: `signInWithOAuth` → sağlayıcı → `/auth/callback` (kod oturuma çevrilir, hata `/login?giris=…`).
- Mobil (PKCE): `signInWithOAuth({ skipBrowserRedirect })` → `openAuthSessionAsync` → `savoop://auth/callback?code=…`
  (Expo Go'da `exp://…/--/auth/callback`) → `exchangeCodeForSession`.
- iOS Apple: `expo-apple-authentication` + nonce (`expo-crypto`) → `signInWithIdToken`. Apple adı yalnızca ilk
  girişte verir; görünen ad olarak kaydedilir.
- Aynı e-postayla daha önce şifreyle açılmış hesap varsa Supabase hesapları e-posta üzerinden birleştirir.

Aşağıda `<SUPABASE_URL>`, Supabase'in dış adresi (mobil ve web `.env` dosyalarındaki adres), `<WEB_URL>` web
uygulamasının adresidir.

## 1. Google Cloud Console

1. Yeni proje (ör. "Savoop") → **APIs & Services › OAuth consent screen**: External, uygulama adı "Savoop",
   destek e-postası, kapsamlar `openid`, `email`, `profile`. Hazır olunca **Publish app**.
2. **Credentials › Create credentials › OAuth client ID › Web application**
   - Authorized JavaScript origins: `<WEB_URL>` (geliştirmede `http://localhost:3000` de)
   - Authorized redirect URIs: `<SUPABASE_URL>/auth/v1/callback`
3. **Client ID** ve **Client secret**'ı not et. Mobilde de aynı web istemcisi kullanılır (tarayıcı penceresi).

## 2. Apple Developer

1. **Identifiers › App IDs › app.savoop** → *Sign in with Apple* işaretle (iOS yerel giriş için).
2. **Identifiers › Services IDs › +** → ör. `app.savoop.web` (web ve Android için).
   *Sign in with Apple › Configure*: Primary App ID `app.savoop`; Domains: `<SUPABASE_URL>` alan adı (https:// olmadan);
   Return URLs: `<SUPABASE_URL>/auth/v1/callback`.
   > Apple, kendi sahibi olunmayan alan adlarını (ör. IP tabanlı geçici alan adları) reddedebilir. Reddederse Supabase'e kendi alan adını
   > bağla (ör. `api.savoop.app`) ve adresleri ona göre güncelle.
3. **Keys › +** → *Sign in with Apple* yetkili yeni anahtar (Primary App ID `app.savoop`). `.p8` dosyası yalnızca bir
   kez indirilir; **Key ID**'yi not et. (Push bildirimi için olan anahtarda bu yetki yoksa ayrı anahtar gerekir.)
4. **Membership** sayfasından **Team ID**.
5. Gizli anahtarı üret (6 ay geçerli; `.p8` depoya konmaz):

   ```bash
   node scripts/apple-client-secret.mjs --team <TEAM_ID> --key-id <KEY_ID> --client-id app.savoop.web --p8 ~/Downloads/AuthKey_<KEY_ID>.p8
   ```

   Süresi dolmadan aynı komutla yeniden üretip sunucudaki `APPLE_SECRET` değerini değiştir.

## 3. Sunucu (Coolify › savoop › Supabase › auth servisi)

Değerler Coolify ortam değişkenlerine girilir. Coolify'ın Supabase şablonunda auth servisinin ortamı
`ANAHTAR: 'değer'` biçimindedir; `- 'ANAHTAR=değer'` liste satırları karıştırılırsa YAML bozulur ve kayıt tutmaz.
`supabase-auth` › `environment:` altına (ör. `GOTRUE_SMS_AUTOCONFIRM` satırından sonra), aynı girintiyle:

```yaml
      GOTRUE_EXTERNAL_GOOGLE_ENABLED: 'true'
      GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID: '${GOOGLE_CLIENT_ID}'
      GOTRUE_EXTERNAL_GOOGLE_SECRET: '${GOOGLE_SECRET}'
      GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI: '<SUPABASE_URL>/auth/v1/callback'
      GOTRUE_EXTERNAL_APPLE_ENABLED: 'true'
      # Services ID (web/Android) + bundle kimliği (iOS) + Expo Go (geliştirmede iOS yerel giriş)
      GOTRUE_EXTERNAL_APPLE_CLIENT_ID: 'app.savoop.web,app.savoop,host.exp.Exponent'
      GOTRUE_EXTERNAL_APPLE_SECRET: '${APPLE_SECRET}'
      GOTRUE_EXTERNAL_APPLE_REDIRECT_URI: '<SUPABASE_URL>/auth/v1/callback'
```

`API_EXTERNAL_URL` ortam değişkeni `<SUPABASE_URL>/auth/v1` olmalı (e-posta onay bağlantıları buna göre kurulur).

Dönüş adresleri izin listesine (`ADDITIONAL_REDIRECT_URLS`, virgülle, **boşluksuz**):

```
<WEB_URL>/auth/callback,http://localhost:3000/auth/callback,savoop://**,exp://**
```

Kaydedip yeniden başlat; ardından sunucudaki compose dosyasında `GOOGLE` satırlarının göründüğünü kontrol et. `<SUPABASE_URL>/auth/v1/settings` yanıtında `"google": true`,
`"apple": true` görününce düğmeler web'de ve uygulamada kendiliğinden çıkar.

## Mağaza notları

- App Store: uygulamada Google girişi varken Apple girişi de bulunmalı (kural 4.8); iOS'ta Apple'ın kendi düğmesi kullanılır.
- `app.json` içinde `ios.usesAppleSignIn: true` ve `expo-apple-authentication` eklentisi var; yeni derleme gerekir.
