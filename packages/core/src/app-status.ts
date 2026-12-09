// Uygulama durumu: en düşük desteklenen sürüm ve duyurular. Yönetim panelinden ayarlanır,
// istemciler açılışta app_status(platform) ile okur (oturum açmadan da çalışır).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };

export type AppPlatform = 'ios' | 'android' | 'web';

/** Dil kodu → metin ({"tr": "...", "en": "..."}) */
export type LocalizedText = Record<string, string>;

export type Announcement = { id: string; title: LocalizedText; body: LocalizedText; tone: 'info' | 'warning' };

export type AppStatus = {
  min_version: string | null;
  store_url: string | null;
  ai_quick_entry: boolean;
  announcements: Announcement[];
};

/** Hata olursa null: durum okunamazsa uygulama normal açılır */
export async function fetchAppStatus(db: Db, platform: AppPlatform): Promise<AppStatus | null> {
  try {
    const { data, error } = await db.rpc('app_status', { p_platform: platform });
    if (error || !data) return null;
    return data as AppStatus;
  } catch {
    return null;
  }
}

/** Metnin dildeki karşılığı; yoksa İngilizce, o da yoksa Türkçe, o da yoksa ilk dil */
export function localized(text: LocalizedText | null | undefined, locale: string): string {
  if (!text) return '';
  return text[locale] ?? text.en ?? text.tr ?? Object.values(text)[0] ?? '';
}

const parts = (v: string) => v.split('.').map((x) => Number.parseInt(x, 10) || 0);

/** a, b'den eski mi ("1.0.9" < "1.0.10"; eksik basamak 0 sayılır) */
export function versionBelow(a: string, b: string): boolean {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0;
  }
  return false;
}

/** Bu sürüm güncelleme gerektiriyor mu */
export function updateRequired(status: AppStatus | null, version: string | null | undefined): boolean {
  return Boolean(status?.min_version && version && versionBelow(version, status.min_version));
}
