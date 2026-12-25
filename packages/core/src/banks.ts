/**
 * Banka kataloğu: hesap ve kartlara banka rozeti (logo yoksa bankanın renginde baş harfler).
 * Banka kullanıcı seçtiyse o; yoksa addan (takma adlar), o da yoksa TR IBAN'ın banka kodundan bulunur.
 */
import { normalizeIban } from './accounts.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };

export interface Bank {
  code: string;
  name: string;
  initials: string;
  /** rozet zemini */
  color: string;
  /** rozet yazısı */
  ink: string;
  /** TR IBAN'ın 5.–9. haneleri */
  eft_code: string | null;
  /** sadeleştirilmiş takma adlar ("yapi kredi") */
  aliases: string[];
  logo_path: string | null;
}

/** Rozet: katalogdaki banka ya da (tanınmazsa) hesap adının baş harfleri, nötr renkte */
export interface BankBadge {
  bank: Bank | null;
  initials: string;
  color: string;
  ink: string;
  /** ekran okuyucu / ipucu: banka adı */
  label: string | null;
  /** depodaki logo dosyası (bankLogoUrl ile adrese çevrilir); yoksa baş harfler */
  logo: string | null;
}

export const BANK_LOGO_BUCKET = 'bank-logos';

/** Herkese açık logo adresi; supabaseUrl: NEXT_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_URL */
export const bankLogoUrl = (supabaseUrl: string, path: string) =>
  `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${BANK_LOGO_BUCKET}/${encodeURIComponent(path)}`;

export async function fetchBanks(db: Db): Promise<Bank[]> {
  const { data, error } = await db.from('banks').select('code, name, initials, color, ink, eft_code, aliases, logo_path').order('sort_order');
  // eski sunucuda tablo yoksa rozetler baş harfle devam eder
  if (error) return [];
  return (data ?? []) as Bank[];
}

/** Küçük harf, Türkçe harfler sade, harf/rakam dışı boşluk: "Yapı Kredi-Konyaaltı" → "yapi kredi konyaalti" */
export const foldBankText = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâîû]/g, (ch) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[ch] ?? ch)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Addan: kelime sınırında geçen en uzun takma ad ("vakif katilim", "vakif"tan önce gelir); bitişik yazım da tanınır ("İşbankası") */
export function bankFromName(banks: Bank[], name: string): Bank | null {
  const hay = ` ${foldBankText(name)} `;
  let best: Bank | null = null;
  let len = 0;
  for (const b of banks) {
    for (const a of b.aliases) {
      if (a.length > len && (hay.includes(` ${a} `) || hay.includes(` ${a.replaceAll(' ', '')} `))) {
        best = b;
        len = a.length;
      }
    }
  }
  return best;
}

/** TR IBAN'ından: TRkk + 5 haneli banka kodu */
export function bankFromIban(banks: Bank[], iban: string | null | undefined): Bank | null {
  const s = normalizeIban(iban ?? '');
  if (!s.startsWith('TR') || s.length < 9) return null;
  const code = s.slice(4, 9);
  return banks.find((b) => b.eft_code === code) ?? null;
}

/** Otomatik tahmin (seçim yokken): önce ad (Enpara gibi markalar için), sonra IBAN */
export function detectBank(banks: Bank[], a: { name: string; iban?: string | null }): Bank | null {
  return bankFromName(banks, a.name) ?? bankFromIban(banks, a.iban);
}

export function resolveBank(banks: Bank[], a: { name: string; iban?: string | null; bank_code?: string | null }): Bank | null {
  if (a.bank_code) {
    const chosen = banks.find((b) => b.code === a.bank_code);
    if (chosen) return chosen;
  }
  return detectBank(banks, a);
}

/** Tanınmayan hesap: adın ilk iki kelimesinin baş harfleri ("Nakit" → "N", "Ev hesabı" → "EH") */
export function nameInitials(name: string): string {
  const words = name.trim().split(/[\s\-·/]+/).filter((w) => /\p{L}|\p{N}/u.test(w));
  const letters = words.slice(0, 2).map((w) => [...w.replace(/[^\p{L}\p{N}]/gu, '')][0] ?? '');
  return letters.join('').toLocaleUpperCase('tr-TR') || '?';
}

export const NEUTRAL_BADGE = { color: '#8A8F98', ink: '#FFFFFF' } as const;

export function bankBadge(banks: Bank[], a: { name: string; iban?: string | null; bank_code?: string | null }): BankBadge {
  const bank = resolveBank(banks, a);
  return bank
    ? { bank, initials: bank.initials, color: bank.color, ink: bank.ink, label: bank.name, logo: bank.logo_path }
    : { bank: null, initials: nameInitials(a.name), color: NEUTRAL_BADGE.color, ink: NEUTRAL_BADGE.ink, label: null, logo: null };
}

/** Banka seçimi; null: otomatik */
export async function setAccountBank(db: Db, accountId: string, code: string | null): Promise<void> {
  const { error } = await db.rpc('set_account_bank', { p_account: accountId, p_code: code });
  if (error) throw new Error(error.message);
}
