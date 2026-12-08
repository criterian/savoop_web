-- Para tutarları kuruşuyla yazılır (1.250,00 ₺ / ₺1,250.00); uygulamadaki gösterimle aynı.
create or replace function push_money(p_lang text, p numeric) returns text language sql immutable as $$
  select case when p_lang in ('en', 'zh') then '₺' || push_digits(p_lang, to_char(round(p, 2), 'FM999G999G999G990D00'))
              else push_digits(p_lang, to_char(round(p, 2), 'FM999G999G999G990D00')) || ' ₺' end
$$;

-- Eski mobil sürümler transfer ekranında kart borcunu bu metinle gösteriyor; yeni sürümler tutarı çözüp kullanıcının dilinde yazıyor
create or replace function tr_money(p numeric) returns text language sql immutable as $$
  select translate(to_char(round(p, 2), 'FM999G999G999G990D00'), ',.', '.,') || ' ₺'
$$;
