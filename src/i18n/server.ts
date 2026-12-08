import { createI18n, defaultLocale, type I18n, type Locale, type NumberFormatId } from "@savoop/core";
import { lang } from "next/root-params";
import { cache } from "react";

import { parseLangParam } from "./cookie";
import { loadMessages } from "./messages";

/** Sayfanın kök parametresi: dil ve seçilmişse sayı yazımı ("tr", "tr-period"); proxy adres çubuğunu değiştirmeden ekler */
const rootParam = cache(async () => parseLangParam(await lang()) ?? { locale: defaultLocale, numberFormat: "auto" as NumberFormatId });

/** Sayfanın dili */
export async function getLocale(): Promise<Locale> {
  return (await rootParam()).locale;
}

/** Kullanıcının seçtiği sayı yazımı ('auto': dilin yazımı) */
export async function getNumberFormat(): Promise<NumberFormatId> {
  return (await rootParam()).numberFormat;
}

/** Sunucu bileşenlerinde çeviri ve biçimler: const { t, f } = await getI18n() */
export const getI18n = cache(async (): Promise<I18n> => {
  const { locale, numberFormat } = await rootParam();
  return createI18n(locale, await loadMessages(locale), undefined, numberFormat);
});

/** Route handler ve server action gibi kök parametrenin okunamadığı yerler için */
export const i18nFor = cache(async (locale: Locale): Promise<I18n> => createI18n(locale, await loadMessages(locale)));
