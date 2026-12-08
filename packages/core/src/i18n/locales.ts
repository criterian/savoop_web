/**
 * Desteklenen diller. Cihazın (ya da tarayıcının) dili bunlardan biri değilse İngilizce kullanılır.
 */
export const locales = ['en', 'tr', 'de', 'fr', 'it', 'es', 'pt', 'zh', 'ru', 'ar'] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = 'en';

/** Dil seçicide gösterilen adlar (her dil kendi adıyla) */
export const localeNames: Record<Locale, string> = {
  en: 'English',
  tr: 'Türkçe',
  de: 'Deutsch',
  fr: 'Français',
  it: 'Italiano',
  es: 'Español',
  pt: 'Português',
  zh: '简体中文',
  ru: 'Русский',
  ar: 'العربية',
};

/** Intl biçimlendirmesinde kullanılan bölge. Arapçada rakamlar Latin (0-9) kalır. */
export const intlLocale: Record<Locale, string> = {
  en: 'en-US',
  tr: 'tr-TR',
  de: 'de-DE',
  fr: 'fr-FR',
  it: 'it-IT',
  es: 'es-ES',
  pt: 'pt-BR',
  zh: 'zh-CN',
  ru: 'ru-RU',
  ar: 'ar-u-nu-latn',
};

/** Sağdan sola yazılan diller */
export const isRtl = (l: Locale) => l === 'ar';

export const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (locales as readonly string[]).includes(v);

/** "pt-PT", "zh_Hant_TW", "de" gibi dil etiketlerinden ilk desteklenen dili seçer; yoksa İngilizce. */
export function matchLocale(tags: readonly (string | null | undefined)[]): Locale {
  for (const tag of tags) {
    const base = tag?.trim().toLowerCase().split(/[-_]/)[0];
    if (isLocale(base)) return base;
  }
  return defaultLocale;
}

/** Accept-Language başlığını tercih sırasına göre dil etiketlerine çevirir: "tr-TR,tr;q=0.9,en;q=0.8" → ["tr-TR","tr","en"] */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(',')
    .map((part, i) => {
      const [tag, ...rest] = part.trim().split(';');
      const q = rest.map((p) => /^q=([\d.]+)$/.exec(p.trim())?.[1]).find(Boolean);
      return { tag: tag!.trim(), q: q ? Number(q) : 1, i };
    })
    .filter((x) => x.tag && x.tag !== '*' && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i)
    .map((x) => x.tag);
}
