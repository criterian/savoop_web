import { isLocale, isNumberFormat, type Locale, type NumberFormatId } from "@savoop/core";

/** Kullanıcının Ayarlar'da seçtiği dilin çerezi; yoksa tarayıcının dili kullanılır */
export const LANG_COOKIE = "savoop-lang";
/** Kullanıcının Ayarlar'da seçtiği sayı yazımının çerezi (1,234.56 · 1.234,56 …); yoksa dilin yazımı */
export const NUMBER_COOKIE = "savoop-number";

/**
 * Sayfa ağacının kök parametresi: dil, seçilmişse sayı yazımıyla birlikte ("tr", "tr-period").
 * Proxy isteği adres çubuğunu değiştirmeden buna yönlendirir; böylece sunucuda oluşan sayfalar da seçilen yazımla gelir.
 */
export const langParam = (locale: Locale, format: NumberFormatId = "auto") => (format === "auto" ? locale : `${locale}-${format}`);

export function parseLangParam(param: string | undefined): { locale: Locale; numberFormat: NumberFormatId } | null {
  if (!param) return null;
  const [l, f] = param.split("-");
  if (!isLocale(l)) return null;
  if (f === undefined) return { locale: l, numberFormat: "auto" };
  return isNumberFormat(f) && f !== "auto" ? { locale: l, numberFormat: f } : null;
}
