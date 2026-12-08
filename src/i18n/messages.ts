import { mergeMessages, type Dict, type Locale } from "@savoop/core";
import { cache } from "react";

/** Her dilin sözlüğü ayrı parçada; yalnız istenen dil yüklenir */
const loaders: Record<Locale, () => Promise<Dict>> = {
  en: () => import("@savoop/core/messages/en").then((m) => m.en),
  tr: () => import("@savoop/core/messages/tr").then((m) => m.tr),
  de: () => import("@savoop/core/messages/de").then((m) => m.de),
  fr: () => import("@savoop/core/messages/fr").then((m) => m.fr),
  it: () => import("@savoop/core/messages/it").then((m) => m.it),
  es: () => import("@savoop/core/messages/es").then((m) => m.es),
  pt: () => import("@savoop/core/messages/pt").then((m) => m.pt),
  zh: () => import("@savoop/core/messages/zh").then((m) => m.zh),
  ru: () => import("@savoop/core/messages/ru").then((m) => m.ru),
  ar: () => import("@savoop/core/messages/ar").then((m) => m.ar),
};

/** Dilin sözlüğü, eksik anahtarlar İngilizceden tamamlanmış olarak */
export const loadMessages = cache(async (locale: Locale): Promise<Dict> => {
  const en = await loaders.en();
  return locale === "en" ? en : mergeMessages(await loaders[locale](), en);
});
