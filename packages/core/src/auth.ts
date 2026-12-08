import { msg, type MessageKey, type Msg } from './i18n/translate.ts';

/** Supabase Auth hata mesajlarının kullanıcıya gösterilecek karşılıkları */
export function authErrorMessage(message: string): Msg {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return msg('auth.error.invalidLogin');
  if (m.includes('email not confirmed')) return msg('auth.error.emailNotConfirmed');
  if (m.includes('already registered')) return msg('auth.error.alreadyRegistered');
  if (m.includes('password should be at least')) return msg('auth.error.passwordMin6');
  if (m.includes('unable to validate email') || m.includes('invalid format')) return msg('auth.error.invalidEmail');
  if (m.includes('rate limit')) return msg('auth.error.rateLimit');
  if (m.includes('network') || m.includes('fetch')) return msg('auth.error.network');
  if (m.includes('provider is not enabled') || m.includes('unsupported provider')) return msg('auth.error.providerDisabled');
  if (m.includes('nonce') || m.includes('id token') || m.includes('audience')) return msg('auth.error.appleFailed');
  if (m.includes('access_denied') || m.includes('cancel')) return msg('auth.error.cancelled');
  if (m.includes('different from the old')) return msg('auth.error.samePassword');
  if (m.includes('code verifier') || m.includes('flow state') || m.includes('otp_expired') || m.includes('expired') || m.includes('session missing'))
    return msg('auth.error.linkExpired');
  return msg('auth.error.generic');
}

// ---------------------------------------------------------------- Şifre sıfırlama

/** Hesap var mı yok mu belli edilmez (e-posta taraması önlenir) */
export const resetSentMessage = (email: string): Msg => msg('auth.resetSent', { email });

/** Yeni şifre ve tekrarı için hata metni; sorun yoksa null */
export function newPasswordError(password: string, confirm: string): Msg | null {
  if (password.length < 6) return msg('auth.error.passwordMin6');
  if (password !== confirm) return msg('auth.error.passwordMismatch');
  return null;
}

/**
 * Oturum şifre sıfırlama bağlantısıyla mı açıldı? GoTrue erişim belirtecinin `amr` alanına
 * yöntem olarak "recovery" yazar; bu durumda kullanıcıya önce yeni şifre sorulur.
 */
export function isRecoverySession(accessToken: string | null | undefined): boolean {
  const part = accessToken?.split('.')[1];
  if (!part) return false;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4);
    const payload = JSON.parse(atob(b64)) as { amr?: { method?: string }[] };
    return !!payload.amr?.some((a) => a.method === 'recovery');
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- Google ve Apple ile giriş

export type OAuthProvider = 'google' | 'apple';
export const oauthProviders: OAuthProvider[] = ['google', 'apple'];
export const oauthLabelKey: Record<OAuthProvider, MessageKey> = { google: 'auth.continueWithGoogle', apple: 'auth.continueWithApple' };
export type AuthProviders = Record<OAuthProvider, boolean>;

/**
 * Sunucuda hangi sağlayıcıların açık olduğu (GoTrue /auth/v1/settings). Düğmeler yalnızca açıksa gösterilir;
 * ulaşılamazsa hepsi kapalı sayılır (e-posta ile giriş her zaman çalışır).
 */
export async function fetchAuthProviders(url: string, anonKey: string): Promise<AuthProviders> {
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, { headers: { apikey: anonKey } });
    if (!res.ok) return { google: false, apple: false };
    const body = (await res.json()) as { external?: Record<string, boolean> };
    return { google: !!body.external?.google, apple: !!body.external?.apple };
  } catch {
    return { google: false, apple: false };
  }
}

/** Sağlayıcıdan dönen adresten PKCE kodunu ya da hatayı çıkarır (sorgu ya da # kısmında olabilir) */
export function oauthResultFromUrl(url: string): { code: string } | { error: string } | null {
  const pick = (part: string) => new URLSearchParams(part);
  const q = url.includes('?') ? pick(url.slice(url.indexOf('?') + 1).split('#')[0]!) : new URLSearchParams();
  const h = url.includes('#') ? pick(url.slice(url.indexOf('#') + 1)) : new URLSearchParams();
  const code = q.get('code') ?? h.get('code');
  if (code) return { code };
  const error = q.get('error_description') ?? h.get('error_description') ?? q.get('error') ?? h.get('error');
  return error ? { error } : null;
}

/** Apple yalnızca ilk girişte ad soyad verir; boş parçaları atıp birleştirir */
export function appleFullName(n: { givenName?: string | null; familyName?: string | null } | null | undefined): string | null {
  const name = [n?.givenName, n?.familyName].filter((x) => x && x.trim()).join(' ').trim();
  return name || null;
}
