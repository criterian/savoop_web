import { createI18n, defaultLocale, isLocale, type I18n, type Locale } from "@savoop/core";
import { lang } from "next/root-params";
import { cache } from "react";

import { loadMessages } from "./messages";

/** Sayfanın dili: adresin kök parametresi (proxy, dil önekini adres çubuğunda göstermeden ekler) */
export async function getLocale(): Promise<Locale> {
  const l = await lang();
  return isLocale(l) ? l : defaultLocale;
}

/** Sunucu bileşenlerinde çeviri ve biçimler: const { t, f } = await getI18n() */
export const getI18n = cache(async (): Promise<I18n> => {
  const locale = await getLocale();
  return createI18n(locale, await loadMessages(locale));
});

/** Route handler ve server action gibi kök parametrenin okunamadığı yerler için */
export const i18nFor = cache(async (locale: Locale): Promise<I18n> => createI18n(locale, await loadMessages(locale)));
