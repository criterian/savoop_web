"use client";

import { createI18n, setInputLocale, type Dict, type I18n, type Locale } from "@savoop/core";
import { createContext, useContext, useMemo, type ReactNode } from "react";

const Ctx = createContext<I18n | null>(null);

/** Kök düzen, sayfanın dilini ve sözlüğünü istemci bileşenlerine bununla geçer */
export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Dict; children: ReactNode }) {
  const value = useMemo(() => {
    // Form doğrulayıcıları sayıları bu dile göre okur (1.250,50 / 1,250.50)
    setInputLocale(locale);
    return createI18n(locale, messages);
  }, [locale, messages]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** İstemci bileşenlerinde çeviri ve biçimler: const { t, f } = useI18n() */
export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n: I18nProvider bulunamadı");
  return v;
}
