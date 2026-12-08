import type { en } from '../messages/en.ts';
import { intlLocale, type Locale } from './locales.ts';
import { pluralSelector } from './plural.ts';

/**
 * Çeviri sözlükleri düz metin ve çoğul biçimlerden oluşur (JSON'a çevrilebilir; web'de sunucudan istemciye geçer).
 *  - "{name}" yer tutucuları parametrelerle doldurulur.
 *  - Çoğul ifadeler { one, other } gibi nesnelerdir; biçim `count` parametresine göre Intl.PluralRules (yoksa plural.ts) ile seçilir.
 *    Diller ihtiyaç duyduğu biçimleri verir (Arapça: zero, one, two, few, many, other).
 */
export type PluralForms = { zero?: string; one?: string; two?: string; few?: string; many?: string; other: string };

type Leaf = string | PluralForms;
type PluralKey = keyof PluralForms;
/** Yalnızca çoğul biçim anahtarlarından oluşan nesne çoğul ifadedir ("other" içeren her grup değil) */
type IsPlural<T> = T extends { other: string } ? (Exclude<keyof T, PluralKey> extends never ? true : false) : false;
export interface Dict {
  [key: string]: Leaf | Dict;
}

/** Bir dilin sözlüğünün biçimi: İngilizce sözlükle aynı anahtarlar */
type Shape<T> = { [K in keyof T]: T[K] extends string ? string : IsPlural<T[K]> extends true ? PluralForms : Shape<T[K]> };
export type Messages = Shape<typeof en>;

type Paths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : IsPlural<T[K]> extends true ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];
/** Sözlükteki tüm anahtarlar: "common.save", "accounts.title" … */
export type MessageKey = Paths<typeof en>;

export type Params = Record<string, string | number>;

/**
 * Çekirdek fonksiyonların döndürdüğü mesaj: anahtar ve parametreler. Arayüz t.msg() ile çevirir.
 * Nesne olması bilerek: düz metin bekleyen yere çevrilmeden verilirse derleyici yakalar.
 */
export type Msg = { key: MessageKey; params?: Params };
export const msg = (key: MessageKey, params?: Params): Msg => (params ? { key, params } : { key });

const PLURAL_KEYS = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
const isPlural = (v: unknown): v is PluralForms =>
  typeof v === 'object' && v !== null && typeof (v as PluralForms).other === 'string' && Object.keys(v).every((k) => PLURAL_KEYS.has(k));

function lookup(d: Dict | undefined, key: string): Leaf | undefined {
  let cur: Leaf | Dict | undefined = d;
  for (const part of key.split('.')) {
    if (!cur || typeof cur !== 'object' || isPlural(cur)) return undefined;
    cur = (cur as Dict)[part];
  }
  return typeof cur === 'string' || isPlural(cur) ? cur : undefined;
}

/** Eksik anahtarları yedek sözlükten (İngilizce) tamamlar; sonuç istemciye tek sözlük olarak geçebilir. */
export function mergeMessages(primary: Dict, fallback: Dict): Dict {
  const out: Dict = { ...fallback };
  for (const [k, v] of Object.entries(primary)) {
    const f = fallback[k];
    out[k] = typeof v === 'object' && !isPlural(v) && f && typeof f === 'object' && !isPlural(f) ? mergeMessages(v, f) : v;
  }
  return out;
}

export interface Translate {
  (key: MessageKey, params?: Params): string;
  /** Yer tutucuların yerine metin dışı parçalar (bağlantı, kalın yazı) koymak için: metin ve parametre parçaları dizisi */
  rich<T>(key: MessageKey, params: Record<string, T | string | number>): (string | T)[];
  /** Anahtar çalışma anında oluşuyorsa (ör. `categories.kind.${kind}`) tür denetimi olmadan çevirir */
  dynamic(key: string, params?: Params): string;
  has(key: string): boolean;
  /** Çekirdekten gelen mesajı çevirir */
  msg(m: Msg): string;
}

export function createTranslator(locale: Locale, messages: Dict, fallback?: Dict): Translate {
  const plural = pluralSelector(locale, intlLocale[locale]);
  const nf = new Intl.NumberFormat(intlLocale[locale]);

  const template = (key: string, params?: Record<string, unknown>): string => {
    const v = lookup(messages, key) ?? lookup(fallback, key);
    if (v === undefined) return key;
    if (typeof v === 'string') return v;
    const count = Number(params?.count ?? 0);
    return v[plural(count)] ?? v.other;
  };
  const value = (k: string, p: Record<string, unknown>) => (k === 'count' && typeof p[k] === 'number' ? nf.format(p[k] as number) : String(p[k]));

  const t = ((key: string, params?: Params) => {
    const s = template(key, params);
    return params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? value(k, params) : m)) : s;
  }) as Translate;

  t.dynamic = (key, params) => t(key as MessageKey, params);
  t.msg = (m) => t(m.key, m.params);
  t.has = (key) => lookup(messages, key) !== undefined || lookup(fallback, key) !== undefined;
  t.rich = <T,>(key: MessageKey, params: Record<string, T | string | number>) => {
    const out: (string | T)[] = [];
    const s = template(key, params);
    let last = 0;
    for (const m of s.matchAll(/\{(\w+)\}/g)) {
      const k = m[1]!;
      if (!(k in params)) continue;
      if (m.index! > last) out.push(s.slice(last, m.index));
      const p = params[k]!;
      out.push(typeof p === 'string' || typeof p === 'number' ? value(k, params) : (p as T));
      last = m.index! + m[0].length;
    }
    if (last < s.length) out.push(s.slice(last));
    return out;
  };
  return t;
}
