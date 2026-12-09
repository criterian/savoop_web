// Uygulama içi geri bildirim: kullanıcı Ayarlar'dan gönderir, yöneticiler admin panelinde okur.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (...args: any[]) => any };

export type FeedbackKind = 'bug' | 'idea' | 'other';
export const feedbackKinds: FeedbackKind[] = ['bug', 'idea', 'other'];

export const FEEDBACK_MIN = 3;
export const FEEDBACK_MAX = 4000;

export type FeedbackInput = {
  kind: FeedbackKind;
  message: string;
  platform: 'ios' | 'android' | 'web';
  appVersion?: string | null;
  osVersion?: string | null;
  device?: string | null;
  locale?: string | null;
};

/** Mesaj gönderilebilir mi (boşluklar sayılmaz) */
export function feedbackValid(message: string): boolean {
  const n = message.trim().length;
  return n >= FEEDBACK_MIN && n <= FEEDBACK_MAX;
}

const cut = (v: string | null | undefined, n: number) => (v ? v.slice(0, n) : null);

/** Hata: 'rate_limited' (günlük sınır) ya da veritabanı mesajı */
export async function sendFeedback(db: Db, input: FeedbackInput): Promise<void> {
  const { error } = await db.from('feedback').insert({
    kind: input.kind,
    message: input.message.trim(),
    platform: input.platform,
    app_version: cut(input.appVersion, 40),
    os_version: cut(input.osVersion, 40),
    device: cut(input.device, 80),
    locale: cut(input.locale, 20),
  });
  if (error) throw new Error(String(error.message).includes('feedback_rate_limited') ? 'rate_limited' : error.message);
}
