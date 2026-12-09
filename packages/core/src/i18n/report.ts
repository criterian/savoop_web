import type { Dict } from './translate.ts';

// Çeviri raporu: her dilde İngilizceye göre eksik anahtarlar ve İngilizcesiyle aynı kalan metinler.
// Çoğul biçimler (one, few, many …) dile göre değiştiği için tek anahtar sayılır.

const PLURAL = /\.(zero|one|two|few|many|other)$/;

function flatten(d: Dict, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  for (const [k, v] of Object.entries(d)) {
    const key = prefix + k;
    if (typeof v === 'object' && v !== null) flatten(v as Dict, `${key}.`, out);
    else out[key] = String(v);
  }
  return out;
}

const base = (k: string) => k.replace(PLURAL, '');

export type TranslationReport = {
  keys: number;
  locales: Record<string, { missing: string[]; untranslated: string[] }>;
};

/**
 * missing: İngilizcede olup bu dilde hiç olmayan anahtarlar (arayüz İngilizceye düşer).
 * untranslated: İngilizcesiyle birebir aynı metinler (marka, birim gibi bilinçli olanlar da çıkar; gözden geçirmek için).
 */
export function translationReport(en: Dict, dicts: Record<string, Dict>): TranslationReport {
  const ref = flatten(en);
  const refBases = new Set(Object.keys(ref).map(base));
  const locales: TranslationReport['locales'] = {};
  for (const [locale, dict] of Object.entries(dicts)) {
    const flat = flatten(dict);
    const have = new Set(Object.keys(flat).map(base));
    const missing = [...refBases].filter((k) => !have.has(k)).sort();
    const untranslated = Object.keys(ref)
      .filter((k) => flat[k] !== undefined && flat[k] === ref[k] && /\p{L}{3}/u.test(ref[k]))
      .sort();
    locales[locale] = { missing, untranslated };
  }
  return { keys: refBases.size, locales };
}
