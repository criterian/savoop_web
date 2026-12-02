/**
 * Kullanıcı hesabı ve üyelik (Ücretsiz / Pro). Üyeliği mağaza ya da ödeme webhook'u yazar;
 * istemci yalnızca okur. Planların adı, fiyatı ve özellikleri tek yerde: burada.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };

export type PlanTier = 'free' | 'pro';

export interface MyAccount {
  display_name: string | null;
  tier: PlanTier;
  status: string;
  provider: string | null;
  current_period_end: string | null;
  member_since: string;
  budget_count: number;
}

export interface Plan {
  tier: PlanTier;
  name: string;
  tagline: string;
  /** TL; null = ücretsiz */
  monthly: number | null;
  yearly: number | null;
}

export const plans: Record<PlanTier, Plan> = {
  free: { tier: 'free', name: 'Ücretsiz', tagline: 'Kişisel bütçe için temel her şey', monthly: null, yearly: null },
  pro: { tier: 'pro', name: 'Pro', tagline: 'Ortak bütçe, içe aktarma ve gelişmiş takip', monthly: 79.99, yearly: 699.99 },
};

/** Karşılaştırma tablosu: true = var, false = yok, metin = sınır */
export const planFeatures: { label: string; free: boolean | string; pro: boolean | string }[] = [
  { label: 'Hesap, kart, kredi ve borç takibi', free: true, pro: true },
  { label: 'Projeksiyon ve dönem bütçesi', free: true, pro: true },
  { label: 'Ödeme hatırlatmaları', free: true, pro: true },
  { label: 'Bütçe sayısı', free: '1', pro: 'Sınırsız' },
  { label: 'Eşinle ya da ailenle ortak bütçe', free: false, pro: true },
  { label: 'Ekstre (PDF) içe aktarma', free: false, pro: true },
  { label: 'Kur ve altın alarmları', free: false, pro: true },
  { label: 'Excel / CSV dışa aktarma', free: false, pro: true },
];

/** Yıllık planın aylık karşılığına göre indirimi, ör. 27 (%) */
export function yearlySavingPct(p: Plan): number {
  if (!p.monthly || !p.yearly) return 0;
  return Math.round((1 - p.yearly / (p.monthly * 12)) * 100);
}

export async function fetchMyAccount(db: Db): Promise<MyAccount | null> {
  const { data, error } = await db.rpc('my_account');
  if (error) throw new Error(error.message);
  const row = (Array.isArray(data) ? data[0] : data) as MyAccount | undefined;
  return row ?? null;
}

export async function updateDisplayName(db: Db, name: string): Promise<void> {
  const { error } = await db.rpc('update_display_name', { p_name: name });
  if (error) throw new Error(error.message);
}

/** Hesabı ve tek sahibi olunan bütçeleri kalıcı olarak siler */
export async function deleteMyAccount(db: Db): Promise<void> {
  const { error } = await db.rpc('delete_my_account');
  if (error) throw new Error(error.message);
}

/** Avatar baş harfleri: "Ali Özen" → "AÖ", ad yoksa e-postanın ilk harfi */
export function initials(name: string | null | undefined, email: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length) return words.slice(0, 2).map((w) => w[0]!.toLocaleUpperCase('tr-TR')).join('');
  return (email ?? '?').trim().charAt(0).toLocaleUpperCase('tr-TR') || '?';
}

/** Görünen ad: profil adı, yoksa e-postanın @ öncesi */
export function displayNameOf(name: string | null | undefined, email: string | null | undefined): string {
  return name?.trim() || (email ?? '').split('@')[0] || 'Kullanıcı';
}

export function validateDisplayName(name: string): string | null {
  return name.trim().length > 60 ? 'Ad en fazla 60 karakter olabilir.' : null;
}

export function validateEmailChange(email: string, current: string | null | undefined): string | null {
  const e = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'Geçerli bir e-posta adresi gir.';
  if (current && e.toLowerCase() === current.toLowerCase()) return 'Bu zaten mevcut e-posta adresin.';
  return null;
}

export function validatePasswordChange(password: string, confirm: string): { password?: string; confirm?: string } {
  const errors: { password?: string; confirm?: string } = {};
  if (password.length < 8) errors.password = 'Şifre en az 8 karakter olmalı.';
  else if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(password) || !/\d/.test(password)) errors.password = 'Şifrede en az bir harf ve bir rakam olsun.';
  if (!errors.password && password !== confirm) errors.confirm = 'Şifreler aynı değil.';
  return errors;
}

/** Hesap silmeyi onaylamak için yazılması gereken kelime */
export const DELETE_CONFIRM_WORD = 'SİL';
export const deleteConfirmed = (typed: string) => typed.trim().toLocaleUpperCase('tr-TR') === DELETE_CONFIRM_WORD;
