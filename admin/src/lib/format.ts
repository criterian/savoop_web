const TZ = "Europe/Istanbul";

export const fmt = {
  date: (v: string | null | undefined) =>
    v ? new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(new Date(v)) : "—",
  dateTime: (v: string | null | undefined) =>
    v
      ? new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(v))
      : "—",
  num: (n: number) => new Intl.NumberFormat("tr-TR").format(n),
  /** "3 saat önce", "dün" */
  ago: (v: string | null | undefined) => {
    if (!v) return "—";
    const diff = (new Date(v).getTime() - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat("tr-TR", { numeric: "auto" });
    const abs = Math.abs(diff);
    if (abs < 60) return "az önce";
    if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
    if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
    if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day");
    if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), "month");
    return rtf.format(Math.round(diff / (86400 * 365)), "year");
  },
};

export const locales = ["tr", "en", "de", "fr", "it", "es", "pt", "ru", "zh", "ar"] as const;

export const planNames: Record<string, string> = { all: "Herkes", pro: "Pro üyeler", free: "Ücretsiz üyeler" };

export const languageNames: Record<string, string> = {
  tr: "Türkçe", en: "İngilizce", de: "Almanca", es: "İspanyolca", fr: "Fransızca",
  it: "İtalyanca", pt: "Portekizce", ru: "Rusça", zh: "Çince", ar: "Arapça", "—": "Bilinmiyor",
};

export const platformNames: Record<string, string> = { ios: "iOS", android: "Android", web: "Web" };

export const providerNames: Record<string, string> = {
  admin: "Panelden verildi", manual: "Elle (eski)", revenuecat: "RevenueCat", app_store: "App Store",
  play: "Google Play", stripe: "Stripe", "—": "Belirtilmemiş",
};

export const authProviderNames: Record<string, string> = { email: "E-posta", google: "Google", apple: "Apple" };

export const feedbackKindNames: Record<string, string> = { bug: "Hata", idea: "Öneri", other: "Diğer" };

export const feedbackStatusNames: Record<string, string> = {
  new: "Yeni", in_progress: "İnceleniyor", done: "Çözüldü", wont_fix: "Yapılmayacak",
};

export const roleNames: Record<string, string> = { owner: "Sahip", support: "Destek" };

export const budgetRoleNames: Record<string, string> = { owner: "Sahip", editor: "Düzenleyici", viewer: "İzleyici" };

export const actionNames: Record<string, string> = {
  "pro.grant": "Pro verildi",
  "pro.change": "Pro süresi değiştirildi",
  "pro.revoke": "Pro geri alındı",
  "feedback.update": "Geri bildirim güncellendi",
  "team.set": "Ekip rolü ayarlandı",
  "team.remove": "Ekipten çıkarıldı",
  "config.update": "Uygulama ayarı değişti",
  "country.set": "Ülke ayarı değişti",
  "holiday.add": "Tatil eklendi",
  "holiday.update": "Tatil düzenlendi",
  "holiday.delete": "Tatil silindi",
  "announcement.create": "Duyuru eklendi",
  "announcement.update": "Duyuru düzenlendi",
  "announcement.delete": "Duyuru silindi",
  "push.test": "Deneme bildirimi gönderildi",
  "push.send": "Toplu bildirim gönderildi",
};

export const holidayKindNames: Record<string, string> = { full: "Tam gün", half: "Arife (yarım gün)" };

/** <input type="datetime-local"> değeri ↔ ISO; panel İstanbul saatiyle çalışır */
export function toLocalInput(v: string | null | undefined) {
  if (!v) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ })
      .formatToParts(new Date(v)).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export const jobNames: Record<string, string> = {
  "savoop-push-reminders": "Ödeme hatırlatmaları",
  "savoop-rates-request": "Kur isteği",
  "savoop-rates-apply": "Kurların işlenmesi",
  "savoop-rates-retry": "Başarısız kurları yeniden deneme",
  "savoop-fx-occurrences": "Dövizli kalemlerin güncellenmesi",
  "savoop-rate-alerts": "Kur alarmları",
};

export const fetchSourceNames: Record<string, string> = {
  tcmb: "TCMB · döviz", truncgil: "Truncgil · piyasa altını", goldapi: "gold-api · ons altın",
};

export const importStatusNames: Record<string, string> = {
  uploaded: "Yüklendi", parsing: "Okunuyor", review: "Onay bekliyor", committed: "Kaydedildi", failed: "Hata",
};

/** "5 * * * *" → "Her saat :05", "20-50/5 * * * *" → "Her saat :20–:50, 5 dk'da bir"; diğerleri olduğu gibi */
export function cronText(s: string) {
  const pad = (v: string) => v.padStart(2, "0");
  const m = /^(\d+) \* \* \* \*$/.exec(s);
  if (m) return `Her saat :${pad(m[1])}`;
  const r = /^(\d+)-(\d+)\/(\d+) \* \* \* \*$/.exec(s);
  if (r) return `Her saat :${pad(r[1])}–:${pad(r[2])}, ${r[3]} dk'da bir`;
  return s;
}
