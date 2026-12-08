-- Kur alarmı bildirimleri artık push_price ile cihazın dilinde biçimleniyor (20261226000000_i18n.sql);
-- tr_price hiçbir yerde kullanılmıyor. tr_money kalıyor: pay_card hata mesajı ve transfer_targets
-- (eski mobil sürümler kart detayını "Toplam borç …" metni olarak bekliyor) hâlâ onu kullanıyor.
drop function if exists tr_price(numeric);
