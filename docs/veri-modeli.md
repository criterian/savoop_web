# Veri modeli

Supabase (Postgres) üzerinde çalışır. Şema: [`supabase/migrations/20261130000000_init.sql`](../supabase/migrations/20261130000000_init.sql) ve [`20261130120000_app.sql`](../supabase/migrations/20261130120000_app.sql) (bütçe oluşturma, yaklaşan ödemeler, üyelik kuralı düzeltmesi) [`20261201000000_entries.sql`](../supabase/migrations/20261201000000_entries.sql) (kart, gelir ve fatura girişi) [`20261201120000_spending.sql`](../supabase/migrations/20261201120000_spending.sql) (taksit ve harcama girişi) [`20261202000000_statement_payments.sql`](../supabase/migrations/20261202000000_statement_payments.sql) (ekstre ödemesi) [`20261202120000_occurrence_amounts.sql`](../supabase/migrations/20261202120000_occurrence_amounts.sql) (fatura tutarı) [`20261203000000_edits.sql`](../supabase/migrations/20261203000000_edits.sql) (düzenleme) [`20261203120000_server_push.sql`](../supabase/migrations/20261203120000_server_push.sql) (sunucu push) [`20261204000000_accounts.sql`](../supabase/migrations/20261204000000_accounts.sql) (hesaplar ve nakit akışı) [`20261205000000_loans_debts.sql`](../supabase/migrations/20261205000000_loans_debts.sql) (krediler, kişisel borç ve alacaklar) [`20261206000000_planned_periodic.sql`](../supabase/migrations/20261206000000_planned_periodic.sql) (dönemsel kalemler, planlı ve muhtemel gider/gelir) [`20261207000000_savings_wealth.sql`](../supabase/migrations/20261207000000_savings_wealth.sql) (vadeli hesap, döviz/altın, birikim hedefleri, net varlık) [`20261208000000_market_rates.sql`](../supabase/migrations/20261208000000_market_rates.sql) (otomatik kurlar) [`20261209000000_rate_watchlist.sql`](../supabase/migrations/20261209000000_rate_watchlist.sql) (özet ekranı kurları) [`20261210000000_categories.sql`](../supabase/migrations/20261210000000_categories.sql) (kategori yönetimi) [`20261211000000_transfers.sql`](../supabase/migrations/20261211000000_transfers.sql) (transfer ve ödemeler) [`20261212000000_transaction_time.sql`](../supabase/migrations/20261212000000_transaction_time.sql) (harcama saati: `transactions.occurred_time`, isteğe bağlı; dönem ve ekstre hesabı yine `occurred_on` ile yapılır) [`20261213000000_currencies.sql`](../supabase/migrations/20261213000000_currencies.sql) (para birimi: nakit, vadesiz ve vadeli hesaplar ile kişisel borçlar döviz olabilir; bakiye hesabın kendi para biriminde, `amount_base` ve toplamlar TCMB kuruyla TL; farklı para birimli transferde `transactions.counter_amount`; düzenli kalem, kart ödemesi ve planlı kalem yalnızca TL hesapla) [`20261214000000_loan_currency.sql`](../supabase/migrations/20261214000000_loan_currency.sql) (döviz kredisi: `loans.currency`, kalemin tutarı dövizde, tekrarların `expected_amount` değeri saatlik kur işiyle TL'ye çevrilir; taksit TL ya da kredinin dövizindeki hesaptan ödenir, döviz ödemesi `recurring_occurrences.actual_fx`) [`20261215000000_subscriptions.sql`](../supabase/migrations/20261215000000_subscriptions.sql) (abonelik: sabit giderde `recurring_items.is_subscription`; karta bağlı kalemde `charge_day` karttan çekim günü, tekrar bu günde oluşup o günün ekstresine girer, `day_of_month` son ödeme günü kalır) [`20261216000000_account.sql`](../supabase/migrations/20261216000000_account.sql) (hesap ve üyelik: `my_account()` ad, plan ve bütçe sayısını döner; `update_display_name()`; `delete_my_account()` kullanıcıyı ve tek sahibi olduğu bütçeleri siler, ortak bütçeleri diğer sahibe bırakır; `subscriptions` satırını yalnızca ödeme webhook'u yazar) [`20261217000000_sharing.sql`](../supabase/migrations/20261217000000_sharing.sql) (ortak bütçe: `budget_invites` tek kullanımlık, 7 gün geçerli `ABCD-EFGH-JKLM` kodları; yalnızca sahip davet eder ve rolleri değiştirir, son sahip düşürülemez ya da ayrılamaz; `my_budgets()` bütçe değiştirici için; seçili bütçe mobilde cihazda, web'de `savoop-budget` çerezinde) [`20261218000000_one_off_income.sql`](../supabase/migrations/20261218000000_one_off_income.sql) (tek seferlik gelir: `kind = 'income'` işlemleri kredi kartına yazılamaz, kategori verilirse gelir kategorisi olmalı; düzenli gelir ya da planlı kalemle eşleşmeyen gelirler `budget_projection` içinde gerçekleştiği dönemin gelirine eklenir, vadeli hesaba işleyen faiz hariç) [`20261219000000_refunds.sql`](../supabase/migrations/20261219000000_refunds.sql) (iade harcamanın üzerinden: `transactions.refund_of`, `refund_transaction()` tamamı ya da kısmi, harcamanın hesabına ve kategorisine yazılır; toplam iade harcamayı aşamaz; harcama silinince iadeleri de silinir) [`20261220000000_entry_time.sql`](../supabase/migrations/20261220000000_entry_time.sql) (kayıt saati: `installment_plans.purchase_time`, `personal_debts.issued_time`, `debt_payments.paid_time`, `planned_items.due_time` ve transferlerden doğan `transactions.occurred_time`; fonksiyon imzaları değişmeden istemcinin gönderdiği `x-entry-time: SS:DD` başlığından tetikleyiciyle yazılır, başlık yoksa düzenlemede eski saat korunur) [`20261221000000_ai_quick_entry.sql`](../supabase/migrations/20261221000000_ai_quick_entry.sql) (Pro yapay zekâ: `is_pro()`, aylık kota `ai_usage`, `ai_quick_entry_context()` ve geçmişe göre `suggest_category()`; ayrıntılar [`yapay-zeka.md`](yapay-zeka.md)) [`20261222000000_transactions_report.sql`](../supabase/migrations/20261222000000_transactions_report.sql) (İşlemler ekranı: `transaction_list` sayfa sayfa ve `transaction_summary` aynı filtreyle; tarih, tür, hesap / kart (transferde iki taraf), kategori (alt kategoriler dahil), tutar aralığı, not araması ve kişi filtreleri; toplamlar TL karşılığıyla, transfer ve kart ödemesi gidere katılmaz) [`20261223000000_transactions_trend.sql`](../supabase/migrations/20261223000000_transactions_trend.sql) (İşlemler grafiği: `transaction_trend` aynı filtreyle gün, hafta ya da ay dilimlerinde gider ve gelir, boş dilimler dahil; `transaction_summary` hesap / karta göre gideri de döner) [`20261224000000_saved_filters.sql`](../supabase/migrations/20261224000000_saved_filters.sql) (Pro kayıtlı filtreler: `saved_filters` kişiye özel, filtre adres çubuğu biçiminde `query` jsonb; yazma yalnızca `save_transaction_filter()` ile, Pro ve kişi başı 20 sınırı; aynı ad üzerine yazar. CSV dışa aktarma istemcide `transactionsCsv` ile: UTF-8 BOM, `;` ayraç, virgüllü ondalık) ve [`20261225000000_rate_alerts.sql`](../supabase/migrations/20261225000000_rate_alerts.sql) (Pro kur ve altın alarmları: `rate_alerts` kişiye özel, "üstüne çıkınca" / "altına inince" hedef fiyat; `save_rate_alert()` Pro, kişi başı 20 ve koşul şu an sağlanıyorsa kurmaz; her saat :19'da `check_rate_alerts()` kurlar işlendikten sonra koşulu sağlananları tek seferlik tetikler ve Expo ile bildirim gönderir; tetiklenen alarm düzenlenince yeniden kurulur. Mobil, alarm kurulunca ödeme hatırlatmaları kapalı olsa da cihazı push için kaydeder), tatil verisi: [`supabase/seed.sql`](../supabase/seed.sql), testler: [`supabase/tests/`](../supabase/tests/).

## Varlıklar

```mermaid
erDiagram
  budgets ||--o{ budget_members : "üyeler"
  budgets ||--o{ accounts : ""
  budgets ||--o{ categories : ""
  accounts ||--o| credit_cards : "kart ise"
  credit_cards ||--o{ card_statements : "döngüler"
  credit_cards ||--o{ installment_plans : ""
  installment_plans ||--o{ installments : "taksitler"
  card_statements ||--o{ installments : "düştüğü ekstre"
  card_statements ||--o{ transactions : "kart harcamaları"
  budgets ||--o{ recurring_items : "gelir / sabit / değişken"
  recurring_items ||--o{ recurring_occurrences : "aylık tekrar"
  card_statements ||--o{ recurring_occurrences : "karttan ödenen fatura"
  accounts ||--o{ transactions : ""
  categories ||--o{ transactions : ""
  categories ||--o{ category_estimates : "elle tahmin"
  credit_cards ||--o{ statement_imports : "yüklenen ekstre"
  statement_imports ||--o{ import_rows : "satırlar"
```

| Tablo | Ne tutar |
|---|---|
| `budgets` | Çalışma alanı. **Ay devir günü** (`period_start_day`), ana para birimi, tatil takvimi ülkesi. |
| `budget_members` | Bütçeye erişen kullanıcılar (owner / editor / viewer). Eşle ortak bütçe hazır. |
| `accounts` | Banka, nakit, kredi kartı, birikim hesapları. Her hesabın kendi para birimi var. |
| `credit_cards` | Kartın son ödeme günü, hesap kesim günü (boşsa son ödeme − 10 gün), limit, isteğe bağlı kart bazında asgari ödeme oranı. |
| `card_statements` | Her kart döngüsü için bir satır: kesim tarihi, kaydırılmamış ve kaydırılmış son ödeme. İlk ihtiyaç anında oluşturulur. |
| `installment_plans` / `installments` | Taksitli harcama ve tek tek taksitleri. Her taksit düştüğü ekstreye bağlı. |
| `recurring_items` / `recurring_occurrences` | Maaş, kira, sözleşmeli telefon, elektrik/su gibi tekrar eden kalemler ve her ayki tekrarları (tahmini ve gerçek tutar). |
| `transactions` | Gerçekleşen hareketler: harcama, gelir, iade, transfer, kart ödemesi. |
| `category_estimates` | Kullanıcının bir dönem için elle girdiği kategori tahmini. Yoksa otomatik hesaplanır. |
| `statement_imports` / `import_rows` | Yüklenen ekstre dosyası ve ayrıştırılan satırları, kullanıcı onayı beklerken. |
| `holidays`, `fx_rates`, `country_settings` | Resmî tatiller (tam gün / yarım gün), günlük döviz kurları, ülke varsayılanları (asgari ödeme oranı). |
| `subscriptions`, `push_tokens`, `profiles` | Pro/ücretsiz üyelik, bildirim cihazları, profil. |

## İş kuralları (SQL fonksiyonu olarak uygulandı ve test edildi)

**Son ödeme kaydırma** — `next_business_day`
Hafta sonu ya da tam gün resmî tatil ise bir sonraki iş günü. Arife ve 28 Ekim (yarım gün) kaydırma sebebi değil.
Örnek: 12 Ara 2026 Cumartesi → 14 Ara Pzt · 1 Oca 2027 → 4 Oca Pzt · 15 May 2027 (arife, Cumartesi) + bayram → 20 May Perşembe.

**Hesap kesim** — `card_cycle_for_due_month`
`statement_day` girildiyse o gün (son ödemeden sonraya düşerse önceki ay). Girilmediyse *kaydırılmamış* son ödeme − 10 gün. Kesim tatilden etkilenmez. Ayda olmayan günler (31) ayın son gününe sabitlenir.

**Harcama hangi ekstreye düşer** — `card_cycle_for_date`
Kesim tarihi harcama tarihine eşit veya sonra olan ilk döngü (kesim günü yapılan harcama o ekstreye dahil). Kart hesabına yazılan her harcama/iade, tetikleyiciyle otomatik olarak ekstresine bağlanır.

**Taksitler** — `generate_installments`
- `total`: toplam ÷ adet, kuruş farkı ilk taksite (1.000 / 3 → 333,34 + 333,33 + 333,33)
- `monthly`: her taksit aynı, toplam = tutar × adet
- `each`: kullanıcı her taksiti yazar; fonksiyon yalnızca ekstre ve tarihleri atar
- `defer_cycles`: ertelemeli başlatma (N ekstre sonra) · `bonus_installments`: artı taksit bilgisi
- `cancel_installment_plan`: iade/iptalde kesilmemiş taksitler iptal edilir

**Bütçe dönemi** — `budget_period`
Devir günü 15 ise dönem 15'i – ertesi ayın 14'ü. Devir günü 31 ise kısa aylarda son güne sabitlenir.

**Kategori tahmini** — `category_estimate`
Önce elle girilmiş tahmin. Yoksa son 3 *tam* dönemin ortalaması; 3 dönemlik geçmiş yoksa mevcut dönemler (1 dönem varsa o dönem). Gelecek dönemler bugünün dönemine göre hesaplanır. **Taksitler ve tekrarlayan kalemler ortalamaya girmez**, çünkü projeksiyonda ayrı satır olarak görünürler; aksi halde çift sayılırlar.

**Değişken fatura tahmini** — `estimate_occurrence`
`avg3` (son 3 gerçek tutar), `last`, `same_month_last_year` (yoksa avg3'e düşer), `manual`. Gerçek tutar girildiğinde tahminin yerini alır ve artık tazelenmez.

**Projeksiyon** — `budget_projection(budget, dönem_sayısı)`
Her dönem için: gelir, sabit, değişken fatura, taksit, tahmini harcama, net kalan. Nakit bakışıyla çalışır: karttan ödenen fatura ve taksitler, **kartın son ödeme gününün** düştüğü döneme yazılır. İçinde bulunulan dönemde gerçekleşen harcama tahmini aşmışsa gerçekleşen kullanılır.

**Ekstre toplamı** — `v_statement_totals`
Peşin harcamalar − iadeler + taksitler + karttaki faturalar (kart ödemeleri toplama girmez; `paid` ve `remaining` ayrıca hesaplanır). Ekstre yüklendiyse bankanın tutarı esas alınır. Asgari ödeme = toplam × `effective_min_payment_rate`.

**Asgari ödeme oranı** — `effective_min_payment_rate`
Öncelik sırası: kart ayarı → bütçenin Ayarlar'daki oranı (`budgets.min_payment_rate`) → bütçenin ülkesinin varsayılanı (`country_settings`, TR = %40) → %40. Başka ülkedeki kullanıcı oranını Ayarlar'dan girer.

**Kart, gelir ve fatura girişi** — `add_card`, `add_recurring`, `recurring_overview`
Kart eklenince hesap + kart satırı birlikte oluşur ve içinde bulunulan döngünün ekstresi açılır (kesim ve son ödeme hemen "Yaklaşan ödemeler"de görünür). Gelir/gider eklenince önümüzdeki 12 ayın tekrarları üretilir; ödeme günü bu ay geçmişse ilk tekrar gelecek ay olur. Değişken fatura `avg3` yöntemiyle başlar: girilen tutar ilk tahmindir, gerçek tutarlar girildikçe son 3 ayın ortalaması kullanılır. Fonksiyonlar çağıranın yetkisiyle çalışır; yalnızca owner/editor yazabilir.

**Taksit ve harcama girişi** — `add_installment_plan`, `installment_overview`, `add_transaction`
Taksit toplam ya da aylık tutarla girilir; taksitler kartın ekstrelerine dağıtılır (erteleme desteklenir). Kartla yapılmayan harcama bütçenin "Banka / nakit" hesabına yazılır; hesap yoksa ilk harcamada açılır. Kart silinince ona bağlı taksit planları, ekstreler ve karttaki işlemler de silinir.

**Ekstre ödemesi** — `pay_statement`, `undo_statement_payments`, `statement_overview`
Ödeme tamamı, asgari ya da başka bir tutar olabilir; banka/nakit hesabından karta yapılan bir `card_payment` işlemi olarak kaydedilir ve ekstreye bağlanır. Kalan sıfırlanınca ekstre `paid`, değilse `partially_paid` olur. Ödenen ekstre "Yaklaşan ödemeler"den düşer, kısmen ödenmişse kalanı görünür. Ekstre durumu ekranda: kesim bekleniyor · ödenecek · son ödeme geçti · ödendi.

**Fatura tutarı ve durum** — `set_occurrence_amount`, `skip_occurrence`, `reset_occurrence`, `occurrence_overview`
Gelen faturanın / ödemenin / gelirin gerçek tutarı girilir ve ödendi (gelirde "geldi") işaretlenir; projeksiyonda tahminin yerini alır. Değişken faturalarda gelecek ayların tahmini hemen tazelenir (son 3 gerçek tutarın ortalaması). Karttan ödenenlerde yalnızca tutar güncellenir; ödeme ekstreyle yapılır. "Bu ay yok" o ayı projeksiyondan ve yaklaşanlardan düşürür; geri al tahmine döndürür. Liste son 45 gün ve önümüzdeki 35 günü gösterir.

**Düzenleme** — `update_card`, `update_recurring`, `update_transaction`, `update_installment_plan`, `update_budget_settings`
Kartın son ödeme ya da kesim günü değişirse `relink_card` karttaki harcamaları, taksitleri ve faturaları yeni ekstrelere yeniden bağlar; boş kalan eski ekstreler silinir. Düzenli kalemin günü, süresi ya da hesabı değişirse bugünden sonraki planlı (tutarı girilmemiş) tekrarlar yeniden üretilir; geçmiş ve tutarı girilmiş tekrarlar korunur (`generate_occurrences`'ın `p_from` sınırı). Taksit planı düzenlenince taksitler yeniden üretilir. Kartın kendi asgari ödeme oranı da buradan girilir.

**Nakit ve vadesiz hesaplar** — `account_balance`, `account_overview`, `add_account`, `update_account`, `set_account_balance`, `add_transfer`
Bakiye = açılış bakiyesi + hesaptaki gelir/iade − harcama − kart ödemesi ± transferler + o hesaba bağlı "ödendi/geldi" işaretli düzenli kalemler. Hesabı boş kalemler ve işlemler bütçenin varsayılan hesabına (ilk nakit/vadesiz) sayılır. "Bakiyeyi güncelle" açılış bakiyesini kaydırarak bankadaki rakama eşitler; geçmiş işlemler korunur. Vadesiz hesapta KMH limiti ve aylık faizi tutulur. Gelir kredi kartına yatamaz; transfer yalnızca nakit/vadesiz hesaplar arasında yapılır (karta ödeme ekstre ödemesidir).

**Günlük nakit akışı** — `cash_flow`, `liquidity`
Nakit + vadesiz hesapların dünkü toplam bakiyesinden başlar; önümüzdeki günlerdeki düzenli giriş/çıkışlar (kartta olmayanlar; erken "ödendi" işaretlenenler de vade gününde), kart ekstrelerinin kalan tutarı (son ödeme günü) ve ileri tarihli işlemlerle gün gün yürüyen bakiye üretir. Kategori bazlı tahmini harcamalar günü belli olmadığı için dahil değildir. Uygulama bu akıştan "eksiye düşüyor / KMH kullanılacak / KMH limitini aşıyor" uyarısını üretir (`cashFlowAlert`).

**Krediler** — `add_loan`, `update_loan`, `close_loan`, `loan_overview`
Kredi, iş gününe kayan aylık sabit ödeme (`recurring_items`) ve ona bağlı `loans` kaydıdır (tür, banka, çekilen tutar, aylık faiz, vade). Taksit ya da faizden biri yeterlidir; biri boşsa eşit taksit formülüyle diğeri hesaplanır. Ödemeye başlanmış bir kredi eklenirken ilk taksit tarihi geçmişteyse geçmiş taksitler üretilmez, ödenmiş sayılır (`paid_before`). Kalan anapara taksit sayısından hesaplanır. Erken kapamada ödenen tutar tek bir ödeme olarak hesaptan düşer, sonraki taksitler silinir. Taksitler projeksiyona, nakit akışına, yaklaşan ödemelere ve hatırlatmalara normal ödeme olarak girer.

**Kişisel borç ve alacaklar** — `add_debt`, `update_debt`, `add_debt_payment`, `debt_overview`, `v_debt_balances`
Birine verilen (alacak) ya da birinden alınan (borç) para; isteğe bağlı vade ve hesap. Hesap seçildiyse verildiği gün hesaptan çıkar / hesaba girer; parça parça tahsilat ve geri ödemeler de seçilen hesaba yansır. Kalandan fazla ödeme reddedilir. Vadesi gelen kalan tutar yaklaşanlarda, nakit akışında ve hatırlatmalarda görünür.

**Dönemsel kalemler** — `recurring_items.interval_months`
Düzenli kalem 1, 2, 3, 4, 6 ya da 12 ayda bir tekrarlanabilir (kasko, MTV, emlak vergisi, yıllık aidat, üç aylık prim). İlk tekrar `start_date`'in ayındadır, sonrakiler aynı günde `interval_months` adımla gelir; `months_count` dönemsel kalemlerde toplam kaç kez ödeneceğidir. Uygulama aylık karşılığını (tutar / aralık) "her ay kenara koy" önerisi olarak gösterir. Krediler gelir/ödeme listesinde görünmez; kendi sayfalarında yönetilir.

**Planlı ve muhtemel kalemler** — `planned_items`, `add_planned`, `update_planned`, `complete_planned`, `reopen_planned`, `planned_overview`
Tek seferlik gider (kombi bakımı, tatil, okul kaydı) ya da düzensiz gelir (prim, ikramiye, serbest iş). Kesinlik iki düzeydir: "bekleniyor" kalemler projeksiyonun net'ine, nakit akışına (kartla ödenecekler hariç; onlar ekstreyle düşer), yaklaşan ödemelere ve hatırlatmalara girer; "belki" kalemler yalnızca projeksiyondaki `possible_net` ile "muhtemellerle" satırında görünür. "Gerçekleşti" gerçek tutar ve tarihle bir harcama/gelir işlemi oluşturur (`transaction_id`); bu işlem kategori tahminine ikinci kez sayılmaz. İşlem silinirse ya da "geri al" denirse kalem yeniden planlı olur. Karttan ödenecek kalem projeksiyonda kartın son ödeme gününün dönemine yazılır.

**Vadeli hesaplar** — `add_deposit`, `update_deposit`, `mature_deposit`, `deposit_overview`, `deposit_interest`
`accounts.kind = 'savings'`; yıllık brüt faiz, başlangıç, vade ve stopaj tutulur. Beklenen net faiz basit faizle hesaplanır: bakiye × faiz × gün / 365 × (1 − stopaj). Açılışta kaynak hesap seçilirse para oradan transferle gelir. Vade sonunda bankanın işlediği net faiz gelir olarak girilir; ardından ya yeni vadeye yenilenir ya da bakiyenin tamamı bir nakit/vadesiz hesaba aktarılıp vadeli hesap arşivlenir. Vadeli hesaplar nakit akışına ve "Hesaplarında" toplamına girmez (paraya vade sonuna kadar dokunulamaz); vade günü yaklaşanlarda ve hatırlatmalarda görünür. Transfer artık vadeli hesaplara da yapılabilir.

**Döviz, altın ve yatırımlar** — `holdings`, `save_holding`, `set_holding_price`
Tür (döviz, altın, hisse, fon, kripto, diğer), birim, miktar ve 1 birimin TL fiyatı. Döviz ve altın bir kura bağlanabilir (`price_code`); bağlıysa fiyat otomatik güncellenir. Elle fiyat girilince otomatik güncelleme kapanır; elle fiyatlı döviz ve altında aynı birimdeki kayıtların fiyatı birlikte değişir. Toplam maliyet girilirse kâr/zarar gösterilir.

**Otomatik kurlar** — `market_rates`, `request_market_rates`, `apply_market_rates`, `parse_tcmb`, `parse_truncgil`
Saatte bir (`savoop-rates-request` her saatin 15'inde, `savoop-rates-apply` 17'sinde) sunucu pg_net ile üç kaynağı çeker: döviz alış kurları TCMB'den (`today.xml`, iş günleri ~15:30'da yayımlanır; hafta sonu son iş gününün kuru kalır), gram/çeyrek/yarım/tam/cumhuriyet altını, 22 ayar bilezik ve gram gümüş Türkiye piyasa alış fiyatlarından (finans.truncgil.com, resmî olmayan kaynak), ons altın gold-api.com'dan (USD × TCMB doları). Piyasa kaynağı 6 saatten uzun yanıt vermezse gram altın onstan hesaplanır. Yanıtlar `rate_fetches` ile izlenir; hatalı yanıt atlanır, eski kur kalır. Kurlar her oturum açmış kullanıcıya okunur, yalnızca sunucu işleri yazar.

**Özet ekranı kurları** — `rate_watchlist`, `set_rate_watchlist`, `my_rates`
Her kullanıcı özet ekranında görmek istediği en fazla 12 kuru seçer (sırasıyla); seçim yoksa dolar, euro, gram ve çeyrek altın gösterilir. Kur tarihi değişince eski fiyat `prev_price`/`prev_date`'e taşınır; değişim yüzdesi önceki güne göredir (gün içi güncellemeler önceki günü bozmaz).

**Birikim hedefleri** — `savings_goals`, `save_goal`, `goal_overview`
Hedef tutar ve isteğe bağlı tarih. Bir hesaba bağlıysa ilerleme o hesabın bakiyesinden, değilse elle girilen tutardan okunur. Tarih varsa kalan tutar kalan aylara bölünerek aylık ayrılması gereken tutar bulunur.

**Net varlık** — `net_worth_parts` + uygulamada `netWorthFrom`
Varlıklar: nakit ve vadesiz, vadeli, döviz/altın/yatırım, alacaklar. Borçlar: kart borcu (kesilmiş ekstrelerin kalanı + henüz kesilmemiş ekstrelerdeki harcama ve taksitler; gelecekteki düzenli ödemeler borç sayılmaz), kredilerin kalan anaparası (faiz bilinmiyorsa taksitten bulunan faizle), kişilere borçlar. Eksideki (KMH) nakit borç tarafında sayılır.

**Kategoriler** — `add_category`, `update_category`, `move_category`, `delete_category`, `category_tree`
İki seviye: kategori ve alt kategori (alt kategorinin altına kategori eklenemez; alt kategori üst kategorisiyle aynı türdedir). Aynı düzeyde aynı ad kullanılamaz. Tahmini bütçe ve projeksiyon üst kategori düzeyindedir; alt kategorilerin harcamaları üst kategoriye toplanır. Sıralama aynı düzeyde yukarı/aşağı taşıyarak yapılır. Silme yumuşaktır (`deleted_at`) ve alt kategorileri de kapsar; hedef seçilirse işlemler, düzenli ve planlı kalemler o kategoriye taşınır, seçilmezse eski kayıtlar kategori adını korur ama tahminlere girmez. Harcama formunda alt kategoriler "Market › Manav" diye listelenir.

**Transfer ve ödeme** — `transfer_targets`, `add_transfer`, `pay_card`, `pay_loan_installment`, `add_debt_payment`
Tek formda para bir nakit, vadesiz ya da vadeli hesaptan çıkar ve şuraya gider: başka bir hesaba (transfer), kredi kartına (tutar ödenmemiş ekstrelere son ödeme tarihi en yakın olandan başlayarak dağıtılır; kart borcundan fazlası reddedilir), kredi taksitine (sıradaki ödenmemiş taksit seçilen hesaptan ödendi işaretlenir; `recurring_occurrences.paid_from_account` ve `paid_on`) ya da kişiye borca. Transferle ödenen taksit bakiyeden ve nakit akışından vade gününde değil ödeme gününde düşer. "Ödendi" geri alınınca ödeme hesabı ve tarihi temizlenir.

**Kart ödemesi harcama değildir.** `card_payment` türü yalnızca bankadan karta para aktarır; harcamalar kart tarafında bir kez sayılır.

## Çoklu para birimi
Her işlem kendi para biriminde (`amount`, `currency`) ve işlem günündeki kurla bütçenin ana para biriminde (`fx_rate`, `amount_base`) saklanır. Raporlar `amount_base` üzerinden hesaplanır, böylece geçmiş kurlar sonradan değişmez. `fx_rates` tablosunu günlük bir Edge Function TCMB'den doldurur.

## Güvenlik (RLS)
Her tabloda `budget_id` bulunur. Okuma bütçe üyelerine, yazma owner/editor'a açıktır. `holidays` ve `fx_rates` herkes tarafından okunur, yalnızca servis rolü yazar. `subscriptions` tablosuna yalnızca ödeme webhook'u yazar.

## Mobil ve çevrimdışı çalışma
- Tüm id'ler uuid; mobil uygulama kaydı çevrimdışıyken **uuid v7** üretip oluşturur.
- Her tabloda `updated_at` var; silme `deleted_at` ile yumuşak silmedir. Bu iki alan senkronizasyon için gerekli.
- Öneri: senkronizasyon katmanı olarak **PowerSync** (self-host edilebilir open edition) + cihazda SQLite. Senkronizasyon `budget_id` bazında gruplanır.
- Tarih hesapları (ekstre, kaydırma, taksit) sunucuda yapılır. Çevrimdışıyken kullanıcıya anında önizleme göstermek için aynı kurallar TypeScript'te paylaşılan bir pakette tekrar yazılacak ve aynı test senaryolarıyla doğrulanacak.

## Zamanlanmış işler (Edge Function + cron)
- **Kurlar:** `pg_cron` her saatin 15. dakikasında `request_market_rates()` ile TCMB, piyasa altın ve ons kaynaklarını ister, 17. dakikasında `apply_market_rates()` yanıtları işleyip otomatik fiyatlı varlıkları günceller.
- **Ödeme hatırlatmaları (push):** `pg_cron` her saatin 5. dakikasında `send_push_reminders()` çalıştırır. `pending_push_reminders()` yerel saati tercih saatine (`notification_prefs.hour`, kullanıcının saat dilimiyle) gelen kullanıcılar için son ödemesi N gün sonra ve bugün olan ödemeleri (isteğe bağlı hesap kesimini) seçer; `pg_net` ile Expo Push Service'e 100'lük paketler halinde gönderilir. `push_log` aynı hatırlatmanın ikinci kez gitmesini engeller. Cihaz `register_push_token` ile token kaydeder; push token alınamazsa (EAS proje kimliği yok, simülatör) uygulama yerel bildirime düşer, ikisi aynı anda çalışmaz.
- Dönem başında: tekrarlayan kalemlerin önümüzdeki 12 ayını üret/tazele (`generate_occurrences`).
- Yıllık: bir sonraki yılın tatil takvimini ekle (dini bayramlar Diyanet takvimine göre).

## Testler
`supabase/tests/scenario.sql`, tasarımlardaki örnek verilerle 175 kontrol çalıştırır: tarih kaydırma, döngüler, üç taksit modu, kuruş farkı, erteleme, iptal, kategori ortalaması, değişken fatura tahmini, projeksiyon, asgari ödeme oranı, kart/gelir/fatura/taksit/harcama girişi, ekstre ödemesi, fatura tutarı, düzenleme, push hatırlatma seçimi, hesaplar ve nakit akışı, krediler, borç/alacak, dönemsel ve planlı kalemler, vadeli hesap, döviz/altın, hedefler, net varlık, otomatik kurlar, döviz hesapları, hesap silme, ortak bütçe davetleri, tek seferlik gelir, iadeler, kayıt saati, yapay zekâ kotası, işlem raporu ve grafiği, kayıtlı filtreler, kur alarmları ve RLS. Hata yakalayan testler (`raises`) PGlite'ta çalışmadığı için tam set sunucuda çalıştırılır.

```bash
cd supabase/tests && npm i @electric-sql/pglite@0.3.3 && node run.mjs supabase_stub.sql ../migrations/20261130000000_init.sql ../migrations/20261130120000_app.sql ../migrations/20261201000000_entries.sql ../migrations/20261201120000_spending.sql ../migrations/20261202000000_statement_payments.sql ../migrations/20261202120000_occurrence_amounts.sql ../migrations/20261203000000_edits.sql ../migrations/20261203120000_server_push.sql ../migrations/20261204000000_accounts.sql ../migrations/20261205000000_loans_debts.sql ../migrations/20261206000000_planned_periodic.sql ../migrations/20261207000000_savings_wealth.sql ../migrations/20261208000000_market_rates.sql ../migrations/20261209000000_rate_watchlist.sql ../migrations/20261210000000_categories.sql ../migrations/20261211000000_transfers.sql ../migrations/20261212000000_transaction_time.sql ../migrations/20261213000000_currencies.sql ../migrations/20261214000000_loan_currency.sql ../migrations/20261215000000_subscriptions.sql ../migrations/20261216000000_account.sql ../migrations/20261217000000_sharing.sql ../migrations/20261218000000_one_off_income.sql ../migrations/20261219000000_refunds.sql ../migrations/20261220000000_entry_time.sql ../migrations/20261221000000_ai_quick_entry.sql ../migrations/20261222000000_transactions_report.sql ../migrations/20261223000000_transactions_trend.sql ../migrations/20261224000000_saved_filters.sql ../migrations/20261225000000_rate_alerts.sql ../seed.sql scenario.sql
```

Aynı senaryo gerçek sunucuda da çalıştırılabilir; her şey sonunda geri alınır, veri bırakmaz. `supabase/.env` içinde `SUPABASE_URL` ve `SUPABASE_SERVICE_ROLE_KEY` gerekir (bu dosya git dışındadır):

```bash
node supabase/tests/remote.mjs
```

SQL çalıştırmak için: `node supabase/sql.mjs dosya.sql` veya `node supabase/sql.mjs -e "select 1"`.

## Kararlaştırılması gerekenler
1. **Ücretsiz / Pro sınırları** (sonra belirlenecek): kaç kart, kaç ekstre yükleme, kaç dönemlik projeksiyon? Şemada yalnızca `subscriptions.tier` var; sınırlar uygulama katmanında uygulanacak.
2. **Ekstre ayrıştırma** (sonraki sürüm): banka PDF formatları farklı; ilk sürümde yalnızca elle giriş.
