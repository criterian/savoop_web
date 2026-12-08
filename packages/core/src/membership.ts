/**
 * Kullanıcı hesabı ve üyelik (Ücretsiz / Pro). Üyeliği mağaza ya da ödeme webhook'u yazar;
 * istemci yalnızca okur. Planların adı, fiyatı ve özellikleri tek yerde: burada.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };
import { msg, type MessageKey, type Msg } from './i18n/translate.ts';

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
  name: MessageKey;
  tagline: MessageKey;
  /** TL; null = ücretsiz */
  monthly: number | null;
  yearly: number | null;
}

export const plans: Record<PlanTier, Plan> = {
  free: { tier: 'free', name: 'membership.plan.free.name', tagline: 'membership.plan.free.tagline', monthly: null, yearly: null },
  pro: { tier: 'pro', name: 'membership.plan.pro.name', tagline: 'membership.plan.pro.tagline', monthly: 79.99, yearly: 699.99 },
};

/** Karşılaştırma tablosu: true = var, false = yok, anahtar = sınır metni */
export const planFeatures: { label: MessageKey; free: boolean | MessageKey; pro: boolean | MessageKey }[] = [
  { label: 'membership.feature.tracking', free: true, pro: true },
  { label: 'membership.feature.projection', free: true, pro: true },
  { label: 'membership.feature.reminders', free: true, pro: true },
  { label: 'membership.feature.budgets', free: 'membership.feature.budgetsFree', pro: 'membership.feature.unlimited' },
  { label: 'membership.feature.sharing', free: false, pro: true },
  { label: 'membership.feature.import', free: false, pro: true },
  { label: 'membership.feature.alerts', free: false, pro: true },
  { label: 'membership.feature.export', free: false, pro: true },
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
/** tag: dile göre büyük harf (Türkçede i → İ) */
export function initials(name: string | null | undefined, email: string | null | undefined, tag?: string): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length) return words.slice(0, 2).map((w) => w[0]!.toLocaleUpperCase(tag)).join('');
  return (email ?? '?').trim().charAt(0).toLocaleUpperCase(tag) || '?';
}

/** Görünen ad: profil adı, yoksa e-postanın @ öncesi */
export function displayNameOf(name: string | null | undefined, email: string | null | undefined, fallback = 'User'): string {
  return name?.trim() || (email ?? '').split('@')[0] || fallback;
}

export function validateDisplayName(name: string): Msg | null {
  return name.trim().length > 60 ? msg('validation.nameMax60') : null;
}

export function validateEmailChange(email: string, current: string | null | undefined): Msg | null {
  const e = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return msg('auth.error.invalidEmail');
  if (current && e.toLowerCase() === current.toLowerCase()) return msg('validation.sameEmail');
  return null;
}

export function validatePasswordChange(password: string, confirm: string): { password?: Msg; confirm?: Msg } {
  const errors: { password?: Msg; confirm?: Msg } = {};
  if (password.length < 8) errors.password = msg('validation.passwordMin8');
  else if (!/\p{L}/u.test(password) || !/\d/.test(password)) errors.password = msg('validation.passwordLetterDigit');
  if (!errors.password && password !== confirm) errors.confirm = msg('auth.error.passwordMismatch');
  return errors;
}

/** Hesap silmeyi onaylamak için yazılan kelime dile göre değişir (t("settings.delete.word")); büyük-küçük harf fark etmez */
export const deleteConfirmed = (typed: string, word: string, tag: string) =>
  typed.trim().toLocaleUpperCase(tag) === word.toLocaleUpperCase(tag);
