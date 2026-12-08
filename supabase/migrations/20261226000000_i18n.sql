-- Çoklu dil: hesap dili, cihaz dili, sunucu bildirimlerinin metinleri ve kullanıcının dilinde varsayılan kategoriler.
-- Desteklenen diller: en, tr, de, fr, it, es, pt (pt-BR), zh (basitleştirilmiş), ru, ar. Bilinmeyen dil İngilizceye düşer.

create or replace function app_lang(p text) returns text language sql immutable as $$
  select case when p in ('en', 'tr', 'de', 'fr', 'it', 'es', 'pt', 'zh', 'ru', 'ar') then p else 'en' end
$$;

-- Hesapta seçilen dil; null: cihazın dili kullanılır
alter table profiles add column if not exists language text
  check (language is null or language in ('en', 'tr', 'de', 'fr', 'it', 'es', 'pt', 'zh', 'ru', 'ar'));

-- Her cihazın dili (hesapta dil seçilmemişse bildirimler bu dilde gider).
-- Mevcut cihazlar yalnızca Türkçe uygulamadan kaydolduğu için Türkçe kabul edilir.
alter table push_tokens add column if not exists language text;
update push_tokens set language = 'tr' where language is null;

drop function if exists register_push_token(text, text);
create function register_push_token(p_token text, p_platform text, p_language text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'oturum gerekli'; end if;
  if p_token !~ '^Expo(nent)?PushToken\[.+\]$' then raise exception 'geçersiz push token'; end if;
  insert into push_tokens (user_id, token, platform, language)
  values (auth.uid(), p_token, p_platform, case when p_language is null then null else app_lang(p_language) end)
  on conflict (token) do update
    set user_id = auth.uid(), platform = excluded.platform, last_seen_at = now(),
        language = coalesce(excluded.language, push_tokens.language);
end $$;
revoke all on function register_push_token(text, text, text) from public, anon;
grant execute on function register_push_token(text, text, text) to authenticated;

-- Sunucunun gönderdiği bildirim metinleri (uygulamanın çeviri dosyalarından üretilir). İstemci erişmez.
create table if not exists i18n_texts (
  lang  text not null,
  key   text not null,
  value text not null,
  primary key (lang, key)
);
alter table i18n_texts enable row level security;
delete from i18n_texts;
insert into i18n_texts (lang, key, value) values
  ('en', 'push.debtInBody', '{amount} to collect. Mark it in Savoop when it arrives.'),
  ('tr', 'push.debtInBody', 'Tahsil edilecek {amount}. Gelince Savoop''ta işaretle.'),
  ('de', 'push.debtInBody', '{amount} sind fällig. Markiere es in Savoop, wenn es eingeht.'),
  ('fr', 'push.debtInBody', '{amount} à recevoir. Marque-le dans Savoop à réception.'),
  ('it', 'push.debtInBody', '{amount} da incassare. Segnalo in Savoop quando arriva.'),
  ('es', 'push.debtInBody', '{amount} por cobrar. Márcalo en Savoop cuando llegue.'),
  ('pt', 'push.debtInBody', '{amount} a receber. Marque no Savoop quando chegar.'),
  ('zh', 'push.debtInBody', '待收 {amount}。收到后在 Savoop 中标记。'),
  ('ru', 'push.debtInBody', 'Получить {amount}. Отметьте в Savoop, когда деньги поступят.'),
  ('ar', 'push.debtInBody', 'مستحق لك {amount}. علّمه في Savoop عند وصوله.'),
  ('en', 'push.debtOutBody', '{amount} to pay. Mark it in Savoop once paid.'),
  ('tr', 'push.debtOutBody', 'Ödenecek {amount}. Ödeyince Savoop''ta işaretle.'),
  ('de', 'push.debtOutBody', '{amount} zu zahlen. Markiere es in Savoop, sobald es bezahlt ist.'),
  ('fr', 'push.debtOutBody', '{amount} à payer. Marque-le dans Savoop une fois payé.'),
  ('it', 'push.debtOutBody', '{amount} da pagare. Segnalo in Savoop dopo il pagamento.'),
  ('es', 'push.debtOutBody', '{amount} por pagar. Márcalo en Savoop cuando lo pagues.'),
  ('pt', 'push.debtOutBody', '{amount} a pagar. Marque no Savoop depois de pagar.'),
  ('zh', 'push.debtOutBody', '待付 {amount}。付款后在 Savoop 中标记。'),
  ('ru', 'push.debtOutBody', 'Оплатить {amount}. Отметьте в Savoop после оплаты.'),
  ('ar', 'push.debtOutBody', 'عليك دفع {amount}. علّمه في Savoop بعد الدفع.'),
  ('en', 'push.debtTitle', '{title} · due {when}'),
  ('tr', 'push.debtTitle', '{title} · vade {when}'),
  ('de', 'push.debtTitle', '{title} · fällig {when}'),
  ('fr', 'push.debtTitle', '{title} · échéance {when}'),
  ('it', 'push.debtTitle', '{title} · scadenza {when}'),
  ('es', 'push.debtTitle', '{title} · vence {when}'),
  ('pt', 'push.debtTitle', '{title} · vence {when}'),
  ('zh', 'push.debtTitle', '{title} · {when}到期'),
  ('ru', 'push.debtTitle', '{title} · срок {when}'),
  ('ar', 'push.debtTitle', '{title} · يستحق {when}'),
  ('en', 'push.depositBody', 'About {amount}. Record the interest and renew, or move it to checking.'),
  ('tr', 'push.depositBody', 'Yaklaşık {amount}. Faizi işleyip yenile ya da vadesize aktar.'),
  ('de', 'push.depositBody', 'Etwa {amount}. Buche die Zinsen und verlängere oder übertrage aufs Girokonto.'),
  ('fr', 'push.depositBody', 'Environ {amount}. Enregistre les intérêts et renouvelle, ou transfère sur le compte courant.'),
  ('it', 'push.depositBody', 'Circa {amount}. Registra gli interessi e rinnova, oppure trasferisci sul conto corrente.'),
  ('es', 'push.depositBody', 'Unos {amount}. Registra los intereses y renueva, o pásalo a la cuenta corriente.'),
  ('pt', 'push.depositBody', 'Cerca de {amount}. Registre os juros e renove, ou transfira para a conta corrente.'),
  ('zh', 'push.depositBody', '约 {amount}。记入利息后续存，或转入活期。'),
  ('ru', 'push.depositBody', 'Около {amount}. Начислите проценты и продлите вклад или переведите на текущий счёт.'),
  ('ar', 'push.depositBody', 'نحو {amount}. سجّل الفائدة وجدّد، أو حوّل إلى الحساب الجاري.'),
  ('en', 'push.depositTitle', '{title} · term deposit matures {when}'),
  ('tr', 'push.depositTitle', '{title} · vadeli hesabın vadesi {when}'),
  ('de', 'push.depositTitle', '{title} · Festgeld fällig {when}'),
  ('fr', 'push.depositTitle', '{title} · dépôt à terme échu {when}'),
  ('it', 'push.depositTitle', '{title} · il deposito scade {when}'),
  ('es', 'push.depositTitle', '{title} · el depósito vence {when}'),
  ('pt', 'push.depositTitle', '{title} · depósito vence {when}'),
  ('zh', 'push.depositTitle', '{title} · 定期存款{when}到期'),
  ('ru', 'push.depositTitle', '{title} · вклад истекает {when}'),
  ('ar', 'push.depositTitle', '{title} · تستحق الوديعة {when}'),
  ('en', 'push.rateAbove', '{name} rose above {price}'),
  ('tr', 'push.rateAbove', '{name} {price} üstüne çıktı'),
  ('de', 'push.rateAbove', '{name} ist über {price} gestiegen'),
  ('fr', 'push.rateAbove', '{name} a dépassé {price}'),
  ('it', 'push.rateAbove', '{name} è salito sopra {price}'),
  ('es', 'push.rateAbove', '{name} subió de {price}'),
  ('pt', 'push.rateAbove', '{name} passou de {price}'),
  ('zh', 'push.rateAbove', '{name} 已涨破 {price}'),
  ('ru', 'push.rateAbove', '{name} поднялся выше {price}'),
  ('ar', 'push.rateAbove', 'ارتفع {name} فوق {price}'),
  ('en', 'push.rateBelow', '{name} fell below {price}'),
  ('tr', 'push.rateBelow', '{name} {price} altına indi'),
  ('de', 'push.rateBelow', '{name} ist unter {price} gefallen'),
  ('fr', 'push.rateBelow', '{name} est passé sous {price}'),
  ('it', 'push.rateBelow', '{name} è sceso sotto {price}'),
  ('es', 'push.rateBelow', '{name} bajó de {price}'),
  ('pt', 'push.rateBelow', '{name} caiu abaixo de {price}'),
  ('zh', 'push.rateBelow', '{name} 已跌破 {price}'),
  ('ru', 'push.rateBelow', '{name} опустился ниже {price}'),
  ('ar', 'push.rateBelow', 'انخفض {name} تحت {price}'),
  ('en', 'push.rateBody', 'Now {price} ({source}). The alert is off; you can set it again in Savoop.'),
  ('tr', 'push.rateBody', 'Şu an {price} ({source}). Alarm kapandı; istersen Savoop''ta yeniden kur.'),
  ('de', 'push.rateBody', 'Aktuell {price} ({source}). Der Alarm ist aus; du kannst ihn in Savoop erneut setzen.'),
  ('fr', 'push.rateBody', 'Actuellement {price} ({source}). L''alerte est désactivée ; tu peux la réactiver dans Savoop.'),
  ('it', 'push.rateBody', 'Ora {price} ({source}). L''avviso è disattivato; puoi reimpostarlo in Savoop.'),
  ('es', 'push.rateBody', 'Ahora {price} ({source}). La alerta se ha desactivado; puedes reactivarla en Savoop.'),
  ('pt', 'push.rateBody', 'Agora {price} ({source}). O alerta foi desativado; você pode reativá-lo no Savoop.'),
  ('zh', 'push.rateBody', '当前 {price}（{source}）。提醒已关闭；可在 Savoop 中重新设置。'),
  ('ru', 'push.rateBody', 'Сейчас {price} ({source}). Оповещение выключено; его можно включить снова в Savoop.'),
  ('ar', 'push.rateBody', 'الآن {price} ({source}). توقف التنبيه؛ يمكنك ضبطه مجددًا في Savoop.'),
  ('en', 'rates.name.ATA', 'Ata gold coin'),
  ('tr', 'rates.name.ATA', 'Ata altın'),
  ('de', 'rates.name.ATA', 'Ata-Goldmünze'),
  ('fr', 'rates.name.ATA', 'Pièce d''or Ata'),
  ('it', 'rates.name.ATA', 'Moneta d''oro Ata'),
  ('es', 'rates.name.ATA', 'Moneda de oro Ata'),
  ('pt', 'rates.name.ATA', 'Moeda de ouro Ata'),
  ('zh', 'rates.name.ATA', 'Ata 金币'),
  ('ru', 'rates.name.ATA', 'Золотая монета «Ата»'),
  ('ar', 'rates.name.ATA', 'عملة أتا الذهبية'),
  ('en', 'rates.name.AYAR14', '14k gold'),
  ('tr', 'rates.name.AYAR14', '14 ayar altın'),
  ('de', 'rates.name.AYAR14', '14-Karat-Gold'),
  ('fr', 'rates.name.AYAR14', 'Or 14 carats'),
  ('it', 'rates.name.AYAR14', 'Oro 14 carati'),
  ('es', 'rates.name.AYAR14', 'Oro de 14 quilates'),
  ('pt', 'rates.name.AYAR14', 'Ouro 14 quilates'),
  ('zh', 'rates.name.AYAR14', '14K 金'),
  ('ru', 'rates.name.AYAR14', 'Золото 585 пробы (14 карат)'),
  ('ar', 'rates.name.AYAR14', 'ذهب عيار 14'),
  ('en', 'rates.name.AYAR18', '18k gold'),
  ('tr', 'rates.name.AYAR18', '18 ayar altın'),
  ('de', 'rates.name.AYAR18', '18-Karat-Gold'),
  ('fr', 'rates.name.AYAR18', 'Or 18 carats'),
  ('it', 'rates.name.AYAR18', 'Oro 18 carati'),
  ('es', 'rates.name.AYAR18', 'Oro de 18 quilates'),
  ('pt', 'rates.name.AYAR18', 'Ouro 18 quilates'),
  ('zh', 'rates.name.AYAR18', '18K 金'),
  ('ru', 'rates.name.AYAR18', 'Золото 750 пробы (18 карат)'),
  ('ar', 'rates.name.AYAR18', 'ذهب عيار 18'),
  ('en', 'rates.name.AYAR22', '22k gold bangle'),
  ('tr', 'rates.name.AYAR22', '22 ayar bilezik'),
  ('de', 'rates.name.AYAR22', '22-Karat-Goldarmreif'),
  ('fr', 'rates.name.AYAR22', 'Bracelet en or 22 carats'),
  ('it', 'rates.name.AYAR22', 'Bracciale d''oro 22 carati'),
  ('es', 'rates.name.AYAR22', 'Brazalete de oro de 22 quilates'),
  ('pt', 'rates.name.AYAR22', 'Pulseira de ouro 22 quilates'),
  ('zh', 'rates.name.AYAR22', '22K 金手镯'),
  ('ru', 'rates.name.AYAR22', 'Золотой браслет 22 карата'),
  ('ar', 'rates.name.AYAR22', 'سوار ذهب عيار 22'),
  ('en', 'rates.name.BESLI', '5 gold coin'),
  ('tr', 'rates.name.BESLI', 'Beşli altın'),
  ('de', 'rates.name.BESLI', 'Fünffach-Goldmünze'),
  ('fr', 'rates.name.BESLI', 'Pièce d''or « cinq »'),
  ('it', 'rates.name.BESLI', 'Moneta d''oro «cinque»'),
  ('es', 'rates.name.BESLI', 'Moneda de oro «cinco»'),
  ('pt', 'rates.name.BESLI', 'Moeda de ouro “cinco”'),
  ('zh', 'rates.name.BESLI', '五倍金币'),
  ('ru', 'rates.name.BESLI', 'Золотая монета «Пятерная»'),
  ('ar', 'rates.name.BESLI', 'عملة ذهبية خماسية'),
  ('en', 'rates.name.CEYREK', 'Quarter gold coin'),
  ('tr', 'rates.name.CEYREK', 'Çeyrek altın'),
  ('de', 'rates.name.CEYREK', 'Viertel-Goldmünze'),
  ('fr', 'rates.name.CEYREK', 'Quart de pièce d''or'),
  ('it', 'rates.name.CEYREK', 'Quarto di moneta d''oro'),
  ('es', 'rates.name.CEYREK', 'Cuarto de moneda de oro'),
  ('pt', 'rates.name.CEYREK', 'Quarto de moeda de ouro'),
  ('zh', 'rates.name.CEYREK', '四分之一金币'),
  ('ru', 'rates.name.CEYREK', 'Четверть золотой монеты'),
  ('ar', 'rates.name.CEYREK', 'ربع عملة ذهبية'),
  ('en', 'rates.name.CUMHURIYET', 'Republic gold coin'),
  ('tr', 'rates.name.CUMHURIYET', 'Cumhuriyet altını'),
  ('de', 'rates.name.CUMHURIYET', 'Republik-Goldmünze'),
  ('fr', 'rates.name.CUMHURIYET', 'Pièce d''or de la République'),
  ('it', 'rates.name.CUMHURIYET', 'Moneta d''oro della Repubblica'),
  ('es', 'rates.name.CUMHURIYET', 'Moneda de oro de la República'),
  ('pt', 'rates.name.CUMHURIYET', 'Moeda de ouro da República'),
  ('zh', 'rates.name.CUMHURIYET', '共和国金币'),
  ('ru', 'rates.name.CUMHURIYET', 'Золотая монета «Республика»'),
  ('ar', 'rates.name.CUMHURIYET', 'عملة الجمهورية الذهبية'),
  ('en', 'rates.name.GRAM', 'Gram gold'),
  ('tr', 'rates.name.GRAM', 'Gram altın'),
  ('de', 'rates.name.GRAM', 'Gramm-Gold'),
  ('fr', 'rates.name.GRAM', 'Gramme d''or'),
  ('it', 'rates.name.GRAM', 'Oro al grammo'),
  ('es', 'rates.name.GRAM', 'Gramo de oro'),
  ('pt', 'rates.name.GRAM', 'Grama de ouro'),
  ('zh', 'rates.name.GRAM', '克金'),
  ('ru', 'rates.name.GRAM', 'Грамм золота'),
  ('ar', 'rates.name.GRAM', 'غرام الذهب'),
  ('en', 'rates.name.GREMSE', 'Gremse gold coin'),
  ('tr', 'rates.name.GREMSE', 'Gremse altın'),
  ('de', 'rates.name.GREMSE', 'Gremse-Goldmünze'),
  ('fr', 'rates.name.GREMSE', 'Pièce d''or Gremse'),
  ('it', 'rates.name.GREMSE', 'Moneta d''oro Gremse'),
  ('es', 'rates.name.GREMSE', 'Moneda de oro Gremse'),
  ('pt', 'rates.name.GREMSE', 'Moeda de ouro Gremse'),
  ('zh', 'rates.name.GREMSE', 'Gremse 金币'),
  ('ru', 'rates.name.GREMSE', 'Золотая монета «Гремсе»'),
  ('ar', 'rates.name.GREMSE', 'عملة غريمسه الذهبية'),
  ('en', 'rates.name.GUMUS', 'Gram silver'),
  ('tr', 'rates.name.GUMUS', 'Gram gümüş'),
  ('de', 'rates.name.GUMUS', 'Gramm-Silber'),
  ('fr', 'rates.name.GUMUS', 'Gramme d''argent'),
  ('it', 'rates.name.GUMUS', 'Argento al grammo'),
  ('es', 'rates.name.GUMUS', 'Gramo de plata'),
  ('pt', 'rates.name.GUMUS', 'Grama de prata'),
  ('zh', 'rates.name.GUMUS', '克银'),
  ('ru', 'rates.name.GUMUS', 'Грамм серебра'),
  ('ar', 'rates.name.GUMUS', 'غرام الفضة'),
  ('en', 'rates.name.HAMIT', 'Hamit gold coin'),
  ('tr', 'rates.name.HAMIT', 'Hamit altın'),
  ('de', 'rates.name.HAMIT', 'Hamit-Goldmünze'),
  ('fr', 'rates.name.HAMIT', 'Pièce d''or Hamit'),
  ('it', 'rates.name.HAMIT', 'Moneta d''oro Hamit'),
  ('es', 'rates.name.HAMIT', 'Moneda de oro Hamit'),
  ('pt', 'rates.name.HAMIT', 'Moeda de ouro Hamit'),
  ('zh', 'rates.name.HAMIT', 'Hamit 金币'),
  ('ru', 'rates.name.HAMIT', 'Золотая монета «Хамит»'),
  ('ar', 'rates.name.HAMIT', 'عملة حميد الذهبية'),
  ('en', 'rates.name.HAS', 'Pure gold'),
  ('tr', 'rates.name.HAS', 'Has altın'),
  ('de', 'rates.name.HAS', 'Feingold'),
  ('fr', 'rates.name.HAS', 'Or pur'),
  ('it', 'rates.name.HAS', 'Oro puro'),
  ('es', 'rates.name.HAS', 'Oro puro'),
  ('pt', 'rates.name.HAS', 'Ouro puro'),
  ('zh', 'rates.name.HAS', '纯金'),
  ('ru', 'rates.name.HAS', 'Чистое золото'),
  ('ar', 'rates.name.HAS', 'ذهب خالص'),
  ('en', 'rates.name.IKIBUCUK', '2.5 gold coin'),
  ('tr', 'rates.name.IKIBUCUK', 'İkibuçuk altın'),
  ('de', 'rates.name.IKIBUCUK', '2,5-fach-Goldmünze'),
  ('fr', 'rates.name.IKIBUCUK', 'Pièce d''or « deux et demi »'),
  ('it', 'rates.name.IKIBUCUK', 'Moneta d''oro «due e mezzo»'),
  ('es', 'rates.name.IKIBUCUK', 'Moneda de oro «dos y medio»'),
  ('pt', 'rates.name.IKIBUCUK', 'Moeda de ouro “dois e meio”'),
  ('zh', 'rates.name.IKIBUCUK', '二点五倍金币'),
  ('ru', 'rates.name.IKIBUCUK', 'Золотая монета «Два с половиной»'),
  ('ar', 'rates.name.IKIBUCUK', 'عملة ذهبية بقيمة اثنين ونصف'),
  ('en', 'rates.name.ONS', 'Gold ounce'),
  ('tr', 'rates.name.ONS', 'Ons altın'),
  ('de', 'rates.name.ONS', 'Unze Gold'),
  ('fr', 'rates.name.ONS', 'Once d''or'),
  ('it', 'rates.name.ONS', 'Oncia d''oro'),
  ('es', 'rates.name.ONS', 'Onza de oro'),
  ('pt', 'rates.name.ONS', 'Onça de ouro'),
  ('zh', 'rates.name.ONS', '金盎司'),
  ('ru', 'rates.name.ONS', 'Унция золота'),
  ('ar', 'rates.name.ONS', 'أونصة الذهب'),
  ('en', 'rates.name.RESAT', 'Reşat gold coin'),
  ('tr', 'rates.name.RESAT', 'Reşat altın'),
  ('de', 'rates.name.RESAT', 'Reşat-Goldmünze'),
  ('fr', 'rates.name.RESAT', 'Pièce d''or Reşat'),
  ('it', 'rates.name.RESAT', 'Moneta d''oro Reşat'),
  ('es', 'rates.name.RESAT', 'Moneda de oro Reşat'),
  ('pt', 'rates.name.RESAT', 'Moeda de ouro Reşat'),
  ('zh', 'rates.name.RESAT', 'Reşat 金币'),
  ('ru', 'rates.name.RESAT', 'Золотая монета «Решат»'),
  ('ar', 'rates.name.RESAT', 'عملة رشاد الذهبية'),
  ('en', 'rates.name.TAM', 'Full gold coin'),
  ('tr', 'rates.name.TAM', 'Tam altın'),
  ('de', 'rates.name.TAM', 'Ganze Goldmünze'),
  ('fr', 'rates.name.TAM', 'Pièce d''or entière'),
  ('it', 'rates.name.TAM', 'Moneta d''oro intera'),
  ('es', 'rates.name.TAM', 'Moneda de oro entera'),
  ('pt', 'rates.name.TAM', 'Moeda de ouro inteira'),
  ('zh', 'rates.name.TAM', '整枚金币'),
  ('ru', 'rates.name.TAM', 'Целая золотая монета'),
  ('ar', 'rates.name.TAM', 'عملة ذهبية كاملة'),
  ('en', 'rates.name.YARIM', 'Half gold coin'),
  ('tr', 'rates.name.YARIM', 'Yarım altın'),
  ('de', 'rates.name.YARIM', 'Halbe Goldmünze'),
  ('fr', 'rates.name.YARIM', 'Demi-pièce d''or'),
  ('it', 'rates.name.YARIM', 'Mezza moneta d''oro'),
  ('es', 'rates.name.YARIM', 'Media moneda de oro'),
  ('pt', 'rates.name.YARIM', 'Meia moeda de ouro'),
  ('zh', 'rates.name.YARIM', '半枚金币'),
  ('ru', 'rates.name.YARIM', 'Половина золотой монеты'),
  ('ar', 'rates.name.YARIM', 'نصف عملة ذهبية'),
  ('en', 'reminders.amountUnknown', 'Amount not known yet'),
  ('tr', 'reminders.amountUnknown', 'Tutar henüz belli değil'),
  ('de', 'reminders.amountUnknown', 'Betrag noch unbekannt'),
  ('fr', 'reminders.amountUnknown', 'Montant pas encore connu'),
  ('it', 'reminders.amountUnknown', 'Importo non ancora noto'),
  ('es', 'reminders.amountUnknown', 'Importe aún desconocido'),
  ('pt', 'reminders.amountUnknown', 'Valor ainda desconhecido'),
  ('zh', 'reminders.amountUnknown', '金额尚未确定'),
  ('ru', 'reminders.amountUnknown', 'Сумма пока неизвестна'),
  ('ar', 'reminders.amountUnknown', 'المبلغ غير معروف بعد'),
  ('en', 'reminders.cardDueBody', 'Statement {amount}. After paying, mark it as paid in Savoop.'),
  ('tr', 'reminders.cardDueBody', 'Ekstre {amount}. Ödedikten sonra Savoop''ta ödendi olarak işaretle.'),
  ('de', 'reminders.cardDueBody', 'Abrechnung {amount}. Markiere sie nach dem Bezahlen in Savoop als bezahlt.'),
  ('fr', 'reminders.cardDueBody', 'Relevé {amount}. Après paiement, marque-le comme payé dans Savoop.'),
  ('it', 'reminders.cardDueBody', 'Estratto conto {amount}. Dopo aver pagato, segnalo come pagato in Savoop.'),
  ('es', 'reminders.cardDueBody', 'Extracto {amount}. Después de pagar, márcalo como pagado en Savoop.'),
  ('pt', 'reminders.cardDueBody', 'Fatura {amount}. Depois de pagar, marque como paga no Savoop.'),
  ('zh', 'reminders.cardDueBody', '账单 {amount}。还款后请在 Savoop 中标记为已付。'),
  ('ru', 'reminders.cardDueBody', 'Выписка {amount}. После оплаты отметьте её как оплаченную в Savoop.'),
  ('ar', 'reminders.cardDueBody', 'الكشف {amount}. بعد الدفع، حدّده كمدفوع في Savoop.'),
  ('en', 'reminders.cardDueBodyNoAmount', 'Statement amount. After paying, mark it as paid in Savoop.'),
  ('tr', 'reminders.cardDueBodyNoAmount', 'Ekstre tutarı. Ödedikten sonra Savoop''ta ödendi olarak işaretle.'),
  ('de', 'reminders.cardDueBodyNoAmount', 'Abrechnungsbetrag. Markiere sie nach dem Bezahlen in Savoop als bezahlt.'),
  ('fr', 'reminders.cardDueBodyNoAmount', 'Montant du relevé. Après paiement, marque-le comme payé dans Savoop.'),
  ('it', 'reminders.cardDueBodyNoAmount', 'Importo dell''estratto conto. Dopo aver pagato, segnalo come pagato in Savoop.'),
  ('es', 'reminders.cardDueBodyNoAmount', 'Importe del extracto. Después de pagar, márcalo como pagado en Savoop.'),
  ('pt', 'reminders.cardDueBodyNoAmount', 'Valor da fatura. Depois de pagar, marque como paga no Savoop.'),
  ('zh', 'reminders.cardDueBodyNoAmount', '账单金额。还款后请在 Savoop 中标记为已付。'),
  ('ru', 'reminders.cardDueBodyNoAmount', 'Сумма выписки. После оплаты отметьте её как оплаченную в Savoop.'),
  ('ar', 'reminders.cardDueBodyNoAmount', 'مبلغ الكشف. بعد الدفع، حدّده كمدفوع في Savoop.'),
  ('en', 'reminders.cardDueTitle', '{title} · due {when}'),
  ('tr', 'reminders.cardDueTitle', '{title} · son ödeme {when}'),
  ('de', 'reminders.cardDueTitle', '{title} · fällig {when}'),
  ('fr', 'reminders.cardDueTitle', '{title} · échéance {when}'),
  ('it', 'reminders.cardDueTitle', '{title} · scadenza {when}'),
  ('es', 'reminders.cardDueTitle', '{title} · vence {when}'),
  ('pt', 'reminders.cardDueTitle', '{title} · vence {when}'),
  ('zh', 'reminders.cardDueTitle', '{title} · {when}到期'),
  ('ru', 'reminders.cardDueTitle', '{title} · срок {when}'),
  ('ar', 'reminders.cardDueTitle', '{title} · يستحق {when}'),
  ('en', 'reminders.cutBody', 'Estimated statement {amount}. You can see the due date in Savoop.'),
  ('tr', 'reminders.cutBody', 'Ekstre tahmini {amount}. Son ödeme tarihini Savoop''ta görebilirsin.'),
  ('de', 'reminders.cutBody', 'Geschätzte Abrechnung {amount}. Den Fälligkeitstag siehst du in Savoop.'),
  ('fr', 'reminders.cutBody', 'Relevé estimé {amount}. Tu peux voir l''échéance dans Savoop.'),
  ('it', 'reminders.cutBody', 'Estratto conto stimato {amount}. Puoi vedere la scadenza in Savoop.'),
  ('es', 'reminders.cutBody', 'Extracto estimado {amount}. Puedes ver el vencimiento en Savoop.'),
  ('pt', 'reminders.cutBody', 'Fatura estimada {amount}. Você pode ver o vencimento no Savoop.'),
  ('zh', 'reminders.cutBody', '预估账单 {amount}。可在 Savoop 中查看到期日。'),
  ('ru', 'reminders.cutBody', 'Ожидаемая выписка {amount}. Дату платежа можно посмотреть в Savoop.'),
  ('ar', 'reminders.cutBody', 'الكشف المقدَّر {amount}. يمكنك رؤية موعد الاستحقاق في Savoop.'),
  ('en', 'reminders.cutBodyNoAmount', 'This period''s statement closes today.'),
  ('tr', 'reminders.cutBodyNoAmount', 'Bu dönemin ekstresi bugün kesiliyor.'),
  ('de', 'reminders.cutBodyNoAmount', 'Die Abrechnung dieses Zeitraums schließt heute.'),
  ('fr', 'reminders.cutBodyNoAmount', 'Le relevé de cette période est arrêté aujourd''hui.'),
  ('it', 'reminders.cutBodyNoAmount', 'L''estratto conto di questo periodo si chiude oggi.'),
  ('es', 'reminders.cutBodyNoAmount', 'El extracto de este periodo se cierra hoy.'),
  ('pt', 'reminders.cutBodyNoAmount', 'A fatura deste período fecha hoje.'),
  ('zh', 'reminders.cutBodyNoAmount', '本期账单今天出账。'),
  ('ru', 'reminders.cutBodyNoAmount', 'Выписка за этот период формируется сегодня.'),
  ('ar', 'reminders.cutBodyNoAmount', 'يُغلق كشف هذه الفترة اليوم.'),
  ('en', 'reminders.cutTitle', '{title} · statement closes today'),
  ('tr', 'reminders.cutTitle', '{title} · hesap kesimi bugün'),
  ('de', 'reminders.cutTitle', '{title} · Abrechnung schließt heute'),
  ('fr', 'reminders.cutTitle', '{title} · relevé arrêté aujourd''hui'),
  ('it', 'reminders.cutTitle', '{title} · l''estratto conto si chiude oggi'),
  ('es', 'reminders.cutTitle', '{title} · el extracto se cierra hoy'),
  ('pt', 'reminders.cutTitle', '{title} · fatura fecha hoje'),
  ('zh', 'reminders.cutTitle', '{title} · 今天出账'),
  ('ru', 'reminders.cutTitle', '{title} · выписка сегодня'),
  ('ar', 'reminders.cutTitle', '{title} · يُغلق الكشف اليوم'),
  ('en', 'reminders.dueTitle', '{title} · payment {when}'),
  ('tr', 'reminders.dueTitle', '{title} · ödeme {when}'),
  ('de', 'reminders.dueTitle', '{title} · Zahlung {when}'),
  ('fr', 'reminders.dueTitle', '{title} · paiement {when}'),
  ('it', 'reminders.dueTitle', '{title} · pagamento {when}'),
  ('es', 'reminders.dueTitle', '{title} · pago {when}'),
  ('pt', 'reminders.dueTitle', '{title} · pagamento {when}'),
  ('zh', 'reminders.dueTitle', '{title} · {when}付款'),
  ('ru', 'reminders.dueTitle', '{title} · платёж {when}'),
  ('ar', 'reminders.dueTitle', '{title} · الدفع {when}'),
  ('en', 'reminders.inDays.one', 'in {count} day'),
  ('en', 'reminders.inDays.other', 'in {count} days'),
  ('tr', 'reminders.inDays.one', '{count} gün sonra'),
  ('tr', 'reminders.inDays.other', '{count} gün sonra'),
  ('de', 'reminders.inDays.one', 'in {count} Tag'),
  ('de', 'reminders.inDays.other', 'in {count} Tagen'),
  ('fr', 'reminders.inDays.one', 'dans {count} jour'),
  ('fr', 'reminders.inDays.other', 'dans {count} jours'),
  ('it', 'reminders.inDays.one', 'tra {count} giorno'),
  ('it', 'reminders.inDays.other', 'tra {count} giorni'),
  ('es', 'reminders.inDays.one', 'en {count} día'),
  ('es', 'reminders.inDays.other', 'en {count} días'),
  ('pt', 'reminders.inDays.one', 'em {count} dia'),
  ('pt', 'reminders.inDays.other', 'em {count} dias'),
  ('zh', 'reminders.inDays.other', '{count} 天后'),
  ('ru', 'reminders.inDays.few', 'через {count} дня'),
  ('ru', 'reminders.inDays.many', 'через {count} дней'),
  ('ru', 'reminders.inDays.one', 'через {count} день'),
  ('ru', 'reminders.inDays.other', 'через {count} дня'),
  ('ar', 'reminders.inDays.few', 'بعد {count} أيام'),
  ('ar', 'reminders.inDays.many', 'بعد {count} يومًا'),
  ('ar', 'reminders.inDays.one', 'بعد يوم واحد'),
  ('ar', 'reminders.inDays.other', 'بعد {count} يوم'),
  ('ar', 'reminders.inDays.two', 'بعد يومين'),
  ('ar', 'reminders.inDays.zero', 'اليوم'),
  ('en', 'reminders.today', 'today'),
  ('tr', 'reminders.today', 'bugün'),
  ('de', 'reminders.today', 'heute'),
  ('fr', 'reminders.today', 'aujourd''hui'),
  ('it', 'reminders.today', 'oggi'),
  ('es', 'reminders.today', 'hoy'),
  ('pt', 'reminders.today', 'hoje'),
  ('zh', 'reminders.today', '今天'),
  ('ru', 'reminders.today', 'сегодня'),
  ('ar', 'reminders.today', 'اليوم'),
  ('en', 'reminders.tomorrow', 'tomorrow'),
  ('tr', 'reminders.tomorrow', 'yarın'),
  ('de', 'reminders.tomorrow', 'morgen'),
  ('fr', 'reminders.tomorrow', 'demain'),
  ('it', 'reminders.tomorrow', 'domani'),
  ('es', 'reminders.tomorrow', 'mañana'),
  ('pt', 'reminders.tomorrow', 'amanhã'),
  ('zh', 'reminders.tomorrow', '明天'),
  ('ru', 'reminders.tomorrow', 'завтра'),
  ('ar', 'reminders.tomorrow', 'غدًا'),
  ('en', 'wealth.holdings.sourceCbrt', 'CBRT buying rate'),
  ('tr', 'wealth.holdings.sourceCbrt', 'TCMB döviz alış kuru'),
  ('de', 'wealth.holdings.sourceCbrt', 'Ankaufskurs der türkischen Zentralbank'),
  ('fr', 'wealth.holdings.sourceCbrt', 'Cours acheteur de la banque centrale turque'),
  ('it', 'wealth.holdings.sourceCbrt', 'Cambio di acquisto della banca centrale turca'),
  ('es', 'wealth.holdings.sourceCbrt', 'Tipo comprador del banco central de Turquía'),
  ('pt', 'wealth.holdings.sourceCbrt', 'Taxa de compra do banco central turco'),
  ('zh', 'wealth.holdings.sourceCbrt', '土耳其央行买入价'),
  ('ru', 'wealth.holdings.sourceCbrt', 'Курс покупки ЦБ Турции'),
  ('ar', 'wealth.holdings.sourceCbrt', 'سعر الشراء لدى البنك المركزي التركي'),
  ('en', 'wealth.holdings.sourceMarket', 'Market buying price'),
  ('tr', 'wealth.holdings.sourceMarket', 'Piyasa alış fiyatı'),
  ('de', 'wealth.holdings.sourceMarket', 'Markt-Ankaufspreis'),
  ('fr', 'wealth.holdings.sourceMarket', 'Prix d''achat du marché'),
  ('it', 'wealth.holdings.sourceMarket', 'Prezzo di acquisto di mercato'),
  ('es', 'wealth.holdings.sourceMarket', 'Precio de compra del mercado'),
  ('pt', 'wealth.holdings.sourceMarket', 'Preço de compra do mercado'),
  ('zh', 'wealth.holdings.sourceMarket', '市场买入价'),
  ('ru', 'wealth.holdings.sourceMarket', 'Рыночная цена покупки'),
  ('ar', 'wealth.holdings.sourceMarket', 'سعر الشراء في السوق');

-- Çoğul kategorisi (Intl.PluralRules ile aynı kurallar, tam sayılar için)
create or replace function push_plural(p_lang text, n int) returns text language sql immutable as $$
  select case
    when p_lang = 'zh' then 'other'
    when p_lang = 'fr' then case when n in (0, 1) then 'one' else 'other' end
    when p_lang = 'ru' then case
      when n % 10 = 1 and n % 100 <> 11 then 'one'
      when n % 10 between 2 and 4 and n % 100 not between 12 and 14 then 'few'
      else 'many' end
    when p_lang = 'ar' then case
      when n = 0 then 'zero' when n = 1 then 'one' when n = 2 then 'two'
      when n % 100 between 3 and 10 then 'few' when n % 100 between 11 and 99 then 'many'
      else 'other' end
    else case when n = 1 then 'one' else 'other' end
  end
$$;

-- Metni getirir, {ad} yer tutucularını doldurur. Dilde yoksa İngilizcesi, o da yoksa null.
create or replace function push_text(p_lang text, p_key text, p_params jsonb default '{}', p_count int default null)
returns text language plpgsql stable set search_path = public as $$
declare v text; r record;
begin
  if p_count is not null then
    select value into v from i18n_texts where lang = p_lang and key = p_key || '.' || push_plural(p_lang, p_count);
    if v is null then select value into v from i18n_texts where lang = p_lang and key = p_key || '.other'; end if;
    p_params := coalesce(p_params, '{}') || jsonb_build_object('count', p_count);
  else
    select value into v from i18n_texts where lang = p_lang and key = p_key;
  end if;
  if v is null then
    if p_lang <> 'en' then return push_text('en', p_key, p_params, p_count); end if;
    return null;
  end if;
  for r in select * from jsonb_each_text(coalesce(p_params, '{}')) loop
    v := replace(v, '{' || r.key || '}', coalesce(r.value, ''));
  end loop;
  return v;
end $$;

-- Para ve fiyat biçimi (₺; ayraçlar dile göre)
create or replace function push_digits(p_lang text, p_formatted text) returns text language sql immutable as $$
  select translate(p_formatted, ',.', case
    when p_lang in ('en', 'zh', 'ar') then ',.'
    when p_lang in ('fr', 'ru') then U&'\00A0,'
    else '.,' end)
$$;
create or replace function push_money(p_lang text, p numeric) returns text language sql immutable as $$
  select case when p_lang in ('en', 'zh') then '₺' || push_digits(p_lang, to_char(round(p), 'FM999G999G999G990'))
              else push_digits(p_lang, to_char(round(p), 'FM999G999G999G990')) || ' ₺' end
$$;
create or replace function push_price(p_lang text, p numeric) returns text language sql immutable as $$
  select case when p_lang in ('en', 'zh') then '₺' else '' end
      || push_digits(p_lang, to_char(p, case when p < 1 then 'FM999G999G990D0000' else 'FM999G999G990D00' end))
      || case when p_lang in ('en', 'zh') then '' else ' ₺' end
$$;

-- Ödeme hatırlatmaları: her cihaz kendi dilinde (hesap dili > cihaz dili > İngilizce)
create or replace function pending_push_reminders(p_now timestamptz default now())
returns table (user_id uuid, token text, reminder_key text, title text, body text)
language sql stable security definer set search_path = public as $$
  with prefs as (
    select np.*, (p_now at time zone np.timezone)::date as local_day
      from notification_prefs np
     where np.enabled and extract(hour from p_now at time zone np.timezone) = np.hour
  ),
  offsets as (
    select p.user_id, p.local_day, p.statement_cut, o.off
      from prefs p
      cross join lateral (select distinct unnest(array[p.days_before, 0]) as off) o
  ),
  items as (
    select o.user_id as uid, o.off, u.*
      from offsets o
      join budget_members m on m.user_id = o.user_id
      cross join lateral upcoming_payments(m.budget_id, o.local_day, o.off) u
     where u.due_date = o.local_day + o.off
       and (u.kind <> 'card_statement' or (o.statement_cut and o.off = 0))
  ),
  tok as (
    select t.user_id, t.token, app_lang(coalesce(pr.language, t.language)) as lang
      from push_tokens t
      left join profiles pr on pr.id = t.user_id
  ),
  base as (
    select i.uid, k.token, k.lang, i.kind, i.title as name, i.amount, i.is_estimate, i.account_name,
           i.kind || ':' || i.title || ':' || i.due_date || ':' || i.off as reminder_key,
           case i.off when 0 then push_text(k.lang, 'reminders.today')
                      when 1 then push_text(k.lang, 'reminders.tomorrow')
                      else push_text(k.lang, 'reminders.inDays', '{}', i.off) end as wh,
           case when coalesce(i.amount, 0) > 0
                then case when i.is_estimate then '~' else '' end || push_money(k.lang, i.amount) end as money
      from items i
      join tok k on k.user_id = i.uid
  ),
  msgs as (
    select b.uid, b.token, b.reminder_key,
           case
             when b.kind = 'card_statement' then push_text(b.lang, 'reminders.cutTitle', jsonb_build_object('title', b.name))
             when b.kind = 'card_due' then push_text(b.lang, 'reminders.cardDueTitle', jsonb_build_object('title', b.name, 'when', b.wh))
             when b.kind = 'deposit_due' then push_text(b.lang, 'push.depositTitle', jsonb_build_object('title', b.name, 'when', b.wh))
             when b.kind in ('debt_in', 'debt_out') then push_text(b.lang, 'push.debtTitle', jsonb_build_object('title', b.name, 'when', b.wh))
             else push_text(b.lang, 'reminders.dueTitle', jsonb_build_object('title', b.name, 'when', b.wh))
           end as title,
           case
             when b.kind = 'card_statement' then
               case when coalesce(b.amount, 0) > 0
                    then push_text(b.lang, 'reminders.cutBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
                    else push_text(b.lang, 'reminders.cutBodyNoAmount') end
             when b.kind = 'card_due' then
               case when b.money is not null
                    then push_text(b.lang, 'reminders.cardDueBody', jsonb_build_object('amount', b.money))
                    else push_text(b.lang, 'reminders.cardDueBodyNoAmount') end
             when b.kind = 'deposit_due' then push_text(b.lang, 'push.depositBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
             when b.kind = 'debt_in' then push_text(b.lang, 'push.debtInBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
             when b.kind = 'debt_out' then push_text(b.lang, 'push.debtOutBody', jsonb_build_object('amount', push_money(b.lang, b.amount)))
             else coalesce(b.money, push_text(b.lang, 'reminders.amountUnknown')) || coalesce(' · ' || b.account_name, '')
           end as body
      from base b
  )
  select m.uid, m.token, m.reminder_key, m.title, m.body
    from msgs m
   where not exists (select 1 from push_log l where l.user_id = m.uid and l.reminder_key = m.reminder_key);
$$;
revoke execute on function pending_push_reminders(timestamptz) from public, anon, authenticated;

-- Kur alarmları: bildirim her cihazın dilinde
create or replace function check_rate_alerts() returns int
language plpgsql security definer set search_path = public as $$
declare v_batch jsonb; v_total int; v_msgs int; v_from int := 0;
begin
  drop table if exists _fired;
  drop table if exists _msgs;
  create temp table _fired on commit drop as
    with hit as (
      update rate_alerts a
         set triggered_at = now(), triggered_price = m.price
        from market_rates m
       where m.code = a.code and a.triggered_at is null and is_pro(a.user_id)
         and ((a.direction = 'above' and m.price >= a.target) or (a.direction = 'below' and m.price <= a.target))
      returning a.id, a.user_id, a.code, a.direction, a.target, m.price, m.name, m.kind
    )
    select * from hit;
  select count(*) into v_total from _fired;

  create temp table _msgs on commit drop as
    select row_number() over (order by f.id, t.token) as rn, t.token, f.id,
           push_text(l.lang, case f.direction when 'above' then 'push.rateAbove' else 'push.rateBelow' end,
             jsonb_build_object(
               'name', coalesce(case when f.kind = 'fx' then f.code end, push_text(l.lang, 'rates.name.' || f.code), f.name),
               'price', push_price(l.lang, f.target))) as title,
           push_text(l.lang, 'push.rateBody', jsonb_build_object(
               'price', push_price(l.lang, f.price),
               'source', push_text(l.lang, case f.kind when 'fx' then 'wealth.holdings.sourceCbrt' else 'wealth.holdings.sourceMarket' end))) as body
      from _fired f
      join push_tokens t on t.user_id = f.user_id
      left join profiles pr on pr.id = f.user_id
      cross join lateral (select app_lang(coalesce(pr.language, t.language)) as lang) l;
  select count(*) into v_msgs from _msgs;

  while v_from < v_msgs loop
    select jsonb_agg(jsonb_build_object('to', token, 'title', title, 'body', body, 'sound', 'default',
                                        'data', jsonb_build_object('kind', 'rate-alert', 'alert', id)) order by rn)
      into v_batch from _msgs where rn > v_from and rn <= v_from + 100;
    perform net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      body := v_batch,
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb);
    v_from := v_from + 100;
  end loop;
  return v_total;
end $$;
revoke execute on function check_rate_alerts() from public, anon, authenticated;

-- Bütçe oluşturma: varsayılan kategori adları istemciden (kullanıcının dilinde) gelir.
-- Eski istemciler adsız çağırırsa Türkçe varsayılanlar kullanılır.
drop function if exists create_budget(text, int, char, char);
create function create_budget(p_name text, p_period_start_day int default 1,
                              p_country char(2) default 'TR', p_base_currency char(3) default 'TRY',
                              p_expense_categories text[] default null, p_income_categories text[] default null)
returns uuid
language plpgsql as $$
declare
  v_id uuid;
  v_exp text[] := coalesce(p_expense_categories, array['Market', 'Yeme-içme', 'Ulaşım', 'Faturalar', 'Sağlık', 'Giyim', 'Eğlence', 'Diğer']);
  v_inc text[] := coalesce(p_income_categories, array['Maaş', 'Diğer gelir']);
begin
  if auth.uid() is null then raise exception 'oturum gerekli'; end if;
  if coalesce(array_length(v_exp, 1), 0) > 20 or coalesce(array_length(v_inc, 1), 0) > 10 then
    raise exception 'çok fazla kategori';
  end if;
  insert into budgets (name, period_start_day, country, base_currency, created_by)
  values (p_name, p_period_start_day, p_country, p_base_currency, auth.uid())
  returning id into v_id;

  insert into categories (budget_id, kind, name, sort_order)
  select v_id, 'expense', left(btrim(n), 60), o
    from unnest(v_exp) with ordinality as t(n, o)
   where btrim(coalesce(n, '')) <> '';
  insert into categories (budget_id, kind, name, include_in_estimate, sort_order)
  select v_id, 'income', left(btrim(n), 60), false, o
    from unnest(v_inc) with ordinality as t(n, o)
   where btrim(coalesce(n, '')) <> '';
  return v_id;
end $$;
revoke all on function create_budget(text, int, char, char, text[], text[]) from public, anon;
grant execute on function create_budget(text, int, char, char, text[], text[]) to authenticated;

notify pgrst, 'reload schema';
