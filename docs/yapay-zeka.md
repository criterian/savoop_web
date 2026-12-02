# Yapay zekâ (Pro): yazarak hızlı giriş ve otomatik kategori

## Ne yapar

- **Yazarak doldur:** Harcama / gelir formunun en üstündeki kutuya "Dün Migros'ta 850 TL, Bonus'la" gibi bir cümle yazılır.
  Claude tür, tutar, hesap ya da kart, kategori, tarih, saat ve notu çıkarır; form yerinde dolar.
  **Hiçbir şey kendiliğinden kaydedilmez**: kullanıcı kontrol edip "Kaydet"e basar.
- **Otomatik kategori:** Not yazılıp kategori boş bırakılınca, bütçenin geçmiş kayıtlarına bakılarak kategori seçilir
  ("Migros Jet" → daha önce seçilen Market). Model kullanılmaz, anında ve ücretsizdir.

İkisi de yalnızca Pro üyelerde çalışır. Pro olmayanlar kutuyu görür, "Doldur"a basınca üyelik bilgisi gösterilir.

## Nasıl çalışır

1. Uygulama `ai-quick-entry` Edge Function'ını kullanıcının oturumuyla çağırır.
2. Fonksiyon `ai_quick_entry_context(bütçe)` sorgusunu çalıştırır. Bu sorgu:
   - yazma yetkisini ve Pro üyeliği denetler,
   - aylık kotayı bir artırır (`ai_usage`, Pro için 300 / ay; `ai_monthly_limit()`),
   - hesap / kart / kategori listesini ve bütçenin son 40 "not → kategori" örneğini döner.
3. Fonksiyon Claude'a (`claude-opus-5-5`, düşük `effort`, yapılandırılmış çıktı) yalnızca bu listeyi, bugünün tarihini ve kullanıcının cümlesini gönderir.
   Hesap ve kategoriler modele kısa referanslarla (a1, c1 …) verilir; model yalnızca listeden seçebilir.
   Ad, e-posta, bakiye ya da hesap numarası gönderilmez.
4. Dönen taslak sunucuda yeniden doğrulanır (kimlikler listeden, tarih / saat biçimli, tutar pozitif, gelirde kart yok) ve uygulamaya gönderilir.

API anahtarı yalnızca sunucuda durur; uygulamalarda yoktur.

## Sunucuya kurulum (bir kez)

Self-hosted Supabase'de Edge Function'lar `volumes/functions/<ad>/index.ts` klasöründen çalışır.

1. `supabase/functions/ai-quick-entry/index.ts` dosyasını sunucudaki Supabase kurulumunda
   `volumes/functions/ai-quick-entry/index.ts` olarak kopyala.
2. Edge Functions servisine (Coolify'da `supabase-edge-functions` / `functions` servisi) ortam değişkeni ekle:
   `ANTHROPIC_API_KEY=<Anthropic Console'dan alınan anahtar>`.
   `SUPABASE_URL` ve `SUPABASE_ANON_KEY` servis tarafından zaten verilir.
3. Servisi yeniden başlat.

Kurulmadan çağrılırsa uygulama "Yapay zekâ sunucuda henüz etkin değil." der.

## Bir hesabı Pro yapmak (ödeme altyapısı gelene kadar, test için)

Üyelik satırını yalnızca sunucu yazabilir; SQL ile:

```sql
insert into subscriptions (user_id, tier, status)
select id, 'pro', 'active' from auth.users where email = '<e-posta>'
on conflict (user_id) do update set tier = 'pro', status = 'active', current_period_end = null;
```

## Maliyet

Bir hızlı giriş, kısa bir istek ve yanıttır (bütçe listesiyle birlikte genelde birkaç bin token).
Aylık 300 hak sınırı maliyeti öngörülebilir tutar. Daha ucuz bir model istenirse `MODEL` sabiti
`claude-haiku-5-5` yapılabilir (sunucu tarafı reddetme yedeği o modelde yoktur).
