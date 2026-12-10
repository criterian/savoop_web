import { redirect } from "next/navigation";
import { cache } from "react";

import { createClient } from "./supabase";

export type AdminRole = "support" | "owner";

/** Oturumdaki kişi: Supabase kullanıcısı, yönetici rolü ve doğrulama düzeyi (istek başına bir kez okunur) */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { supabase, user: null, role: null, aal: "aal1" } as const;
  const { data: me } = await supabase.rpc("admin_me");
  const info = (me ?? {}) as { role?: AdminRole | null; aal?: string };
  return { supabase, user: data.user, role: info.role ?? null, aal: info.aal ?? "aal1" } as const;
});

/**
 * Sayfa ve action'larda kullanılır: oturum yoksa girişe, yönetici değilse "yetkin yok"a,
 * iki adımlı doğrulama yapılmadıysa doğrulamaya gönderir. Asıl denetim veritabanındadır.
 */
export async function requireAdmin(min: AdminRole = "support") {
  const s = await getSession();
  if (!s.user) redirect("/login");
  if (!s.role) redirect("/denied");
  if (s.aal !== "aal2") redirect("/mfa");
  if (min === "owner" && s.role !== "owner") redirect("/");
  return { ...s, user: s.user, role: s.role };
}

const errorText: Record<string, string> = {
  admin_required: "Bu işlem için yönetici olman gerekiyor.",
  mfa_required: "Önce iki adımlı doğrulamayı tamamla.",
  owner_required: "Bu işlemi yalnızca sahip rolündeki yöneticiler yapabilir.",
  not_found: "Kayıt bulunamadı.",
  invalid_date: "Bitiş tarihi bugünden sonra olmalı.",
  store_subscription: "Bu kullanıcının mağaza aboneliği var; üyeliği mağaza yönetiyor, elle değiştirilemez.",
  not_pro: "Kullanıcının Pro üyeliği yok.",
  invalid_status: "Geçersiz durum.",
  last_owner: "Son sahip kaldırılamaz ya da rolü düşürülemez.",
  invalid_field: "Geçersiz ayar.",
  invalid_country: "Ülke kodu iki harf olmalı (ör. TR).",
  invalid_rate: "Oran %0 ile %100 arasında olmalı.",
  invalid_holiday: "Tarih ve ad gerekli (en fazla 120 karakter).",
  holiday_exists: "Bu tarihte zaten bir tatil var.",
  title_required: "En az bir dilde başlık gir.",
  too_long: "Başlık en fazla 120, metin en fazla 1000 karakter olabilir.",
  announcements_ends_at_check: "Bitiş, başlangıçtan sonra olmalı.",
  app_config_min_version: "Sürüm 1.2.3 biçiminde olmalı.",
  app_config_store_url: "Mağaza bağlantısı https:// ile başlamalı.",
  app_config_ai_monthly_limit_check: "Kota 0 ile 100.000 arasında olmalı.",
  invalid_filter: "Geçersiz hedef seçimi.",
  test_required: "Önce aynı metinle kendine deneme gönder (son 1 saat içinde).",
  push_too_soon: "Son toplu gönderimin üzerinden 5 dakika geçmeden yenisi gönderilemez.",
  no_test_device: "Hesabına kayıtlı bir cihaz yok; deneme için uygulamada bildirimlere izin ver.",
  no_audience: "Seçilen hedefte bildirim alabilecek cihaz yok.",
  invalid_bank_code: "Kod 2–30 küçük harf ya da rakam olmalı (ör. garanti).",
  invalid_bank_name: "Banka adı gerekli (en fazla 60 karakter).",
  invalid_initials: "Baş harfler 1–3 karakter olmalı.",
  invalid_color: "Renkler #RRGGBB biçiminde olmalı.",
  invalid_eft_code: "EFT kodu 5 rakam olmalı (ör. 00062).",
  eft_code_taken: "Bu EFT kodu başka bir bankada kayıtlı.",
  bank_exists: "Bu kodla bir banka zaten var.",
  invalid_logo_path: "Logo dosya adı geçersiz.",
};

/** Veritabanı hata kodunu Türkçe mesaja çevirir */
export function errorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  const code = Object.keys(errorText).find((k) => raw.includes(k));
  return code ? errorText[code] : "İşlem tamamlanamadı. Bağlantıyı kontrol edip tekrar dene.";
}

/** admin_* fonksiyonunu çağırır; hata olursa fırlatır */
export async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

// ---------------------------------------------------------------------
// Veri tipleri (supabase/migrations/20261230000000_admin.sql)
// ---------------------------------------------------------------------
export type Overview = {
  users_total: number;
  users_new_7d: number;
  users_new_30d: number;
  active_1d: number;
  active_7d: number;
  active_30d: number;
  pro_active: number;
  pro_by_provider: Record<string, number>;
  budgets_total: number;
  budgets_shared: number;
  feedback_new: number;
  signups_30d: { day: string; count: number }[];
  languages: Record<string, number>;
  countries: Record<string, number>;
  platforms: Record<string, number>;
};

export type UserRow = {
  id: string;
  email: string;
  created_at: string;
  display_name: string | null;
  language: string | null;
  tier: "free" | "pro" | null;
  provider: string | null;
  current_period_end: string | null;
  pro: boolean;
  admin_role: AdminRole | null;
  last_active: string | null;
  budget_count: number;
  platforms: string[];
};

export type Subscription = {
  tier: "free" | "pro";
  provider: string | null;
  status: string;
  current_period_end: string | null;
  updated_at: string;
};

export type FeedbackKind = "bug" | "idea" | "other";
export type FeedbackStatus = "new" | "in_progress" | "done" | "wont_fix";

export type Feedback = {
  id: string;
  user_id: string | null;
  kind: FeedbackKind;
  message: string;
  platform: string | null;
  app_version: string | null;
  os_version: string | null;
  device: string | null;
  locale: string | null;
  status: FeedbackStatus;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
  email?: string | null;
  display_name?: string | null;
};

export type AdminAction = {
  id: number;
  admin_id: string | null;
  admin_email: string | null;
  action: string;
  target_user: string | null;
  target_email: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  note: string | null;
  created_at: string;
};

export type UserDetail = {
  id: string;
  email: string;
  created_at: string;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  last_active: string | null;
  banned_until: string | null;
  providers: string[];
  mfa: boolean;
  profile: { display_name: string | null; language: string | null; number_format: string | null; timezone: string } | null;
  subscription: Subscription | null;
  pro: boolean;
  admin_role: AdminRole | null;
  budgets: { id: string; name: string; role: string; country: string; currency: string; created_at: string; members: number }[];
  devices: { platform: string; language: string | null; created_at: string; last_seen_at: string }[];
  reminders: boolean | null;
  ai_calls_month: number;
  ai_limit: number;
  feedback: Pick<Feedback, "id" | "kind" | "message" | "status" | "platform" | "app_version" | "created_at">[];
  actions: Pick<AdminAction, "id" | "admin_email" | "action" | "before" | "after" | "note" | "created_at">[];
};

export type TeamMember = { user_id: string; email: string; role: AdminRole; created_at: string; mfa: boolean };

export type Paged<T> = { total: number; rows: T[] };

export type SystemJob = {
  jobname: string; schedule: string; active: boolean;
  last_status: string | null; last_start: string | null; last_end: string | null; last_message: string | null;
  runs_24h: number; failed_24h: number; last_fail_at: string | null; last_fail_message: string | null;
};

export type SystemStatus = {
  checked_at: string;
  jobs: SystemJob[];
  sources: { source: string; ok_24h: number; fail_24h: number; ok_7d: number; fail_7d: number; last_ok: string | null }[];
  fetch_errors: { source: string; created_at: string; reason: string }[];
  rates: { code: string; name: string; kind: string; unit: string; price: number; source: string; rate_date: string; fetched_at: string }[];
  push: {
    tokens: number; users: number; by_platform: Record<string, number>; stale_tokens: number;
    days: { day: string; reminders: number; alerts: number }[];
    tickets_ok: number; ticket_errors: Record<string, number>;
  };
  ai: {
    limit: number; month: string; calls: number; users: number; at_limit: number;
    months: { month: string; users: number; calls: number }[];
    top: { user_id: string; email: string | null; calls: number }[];
  };
  imports: {
    by_status: Record<string, number>; stuck: number;
    failed: { id: string; created_at: string; file_type: string | null; error: string | null; user_id: string | null; email: string | null }[];
  };
};

export type AppConfig = {
  ai_monthly_limit: number; ai_quick_entry_enabled: boolean;
  min_version_ios: string | null; min_version_android: string | null;
  store_url_ios: string | null; store_url_android: string | null;
  updated_at: string;
};

export type Holiday = { country: string; day: string; kind: "full" | "half"; name: string };

export type Announcement = {
  id: string; title: Record<string, string>; body: Record<string, string>; tone: "info" | "warning";
  platforms: string[]; starts_at: string; ends_at: string | null; active: boolean; created_at: string;
};

export type Settings = {
  now: string;
  config: AppConfig;
  countries: { country: string; min_payment_rate: number; updated_at: string }[];
  holidays: Holiday[];
  announcements: Announcement[];
};

export type PushAudience = { users: number; tokens: number; by_language: Record<string, number> };

export type PushCampaign = {
  id: string; title: Record<string, string>; body: Record<string, string>;
  filters: { languages: string[]; plan: "all" | "pro" | "free"; platforms: string[] };
  test: boolean; users: number; tokens: number; created_at: string; admin_email: string | null;
  answered: number; ok: number; errors: number;
};

export type Analytics = {
  today: string;
  funnel: { signed_up: number; confirmed: number; has_budget: number; first_tx: number; ten_tx: number; active_7d: number };
  dau: { day: string; users: number }[];
  wau: number; mau: number;
  retention: { week: string; size: number; weeks: { n: number; active: number; complete: boolean }[] }[];
};

// ---------------------------------------------------------------------
// Banka kataloğu (supabase/migrations/20270109000000_banks.sql, 20270110000000_admin_banks.sql)
// ---------------------------------------------------------------------
export type AdminBank = {
  code: string;
  name: string;
  initials: string;
  color: string;
  ink: string;
  eft_code: string | null;
  aliases: string[];
  logo_path: string | null;
  sort_order: number;
  updated_at: string;
  /** bu bankayı elle seçen hesap ve kart sayısı */
  chosen: number;
};

export const BANK_LOGO_BUCKET = "bank-logos";
export const bankLogoUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BANK_LOGO_BUCKET}/${path}`;

/** WCAG kontrast oranı (#RRGGBB) */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
