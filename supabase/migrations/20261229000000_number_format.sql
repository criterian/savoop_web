-- Kullanıcının seçtiği sayı yazımı (Ayarlar): null dilin yazımı demektir.
-- period 1,234.56 · comma 1.234,56 · space 1 234,56 · apostrophe 1'234.56
alter table profiles add column if not exists number_format text
  check (number_format is null or number_format in ('period', 'comma', 'space', 'apostrophe'));
