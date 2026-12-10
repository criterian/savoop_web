"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ActionState } from "@/components/action-form";
import { BANK_LOGO_BUCKET, errorMessage, getSession, requireAdmin, rpc } from "@/lib/admin";

const text = (d: FormData, k: string) => String(d.get(k) ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Her action önce yetkiyi denetler (doğrudan POST ile de çağrılabilirler); veritabanı ayrıca denetler */
async function run(min: "support" | "owner", fn: () => Promise<unknown>, ok: string, paths: string[]): Promise<ActionState> {
  await requireAdmin(min);
  try {
    await fn();
  } catch (e) {
    return { error: errorMessage(e) };
  }
  paths.forEach((p) => revalidatePath(p));
  return { ok };
}

export async function signOut() {
  const { supabase } = await getSession();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Pro ver ya da süresini değiştir. until: "" (süresiz) veya YYYY-AA-GG (o günün sonuna kadar, İstanbul saati) */
export async function setPro(_: ActionState, d: FormData): Promise<ActionState> {
  const user = text(d, "user");
  const until = text(d, "until");
  if (!UUID.test(user)) return { error: "Geçersiz kullanıcı." };
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { error: "Geçersiz tarih." };
  return run(
    "owner",
    () => rpc("admin_set_pro", { p_user: user, p_until: until ? `${until}T23:59:59+03:00` : null, p_note: text(d, "note") }),
    until ? "Pro üyelik kaydedildi." : "Süresiz Pro üyelik verildi.",
    [`/users/${user}`, "/users", "/"],
  );
}

export async function revokePro(_: ActionState, d: FormData): Promise<ActionState> {
  const user = text(d, "user");
  if (!UUID.test(user)) return { error: "Geçersiz kullanıcı." };
  return run("owner", () => rpc("admin_revoke_pro", { p_user: user, p_note: text(d, "note") }), "Pro üyelik geri alındı.",
    [`/users/${user}`, "/users", "/"]);
}

export async function updateFeedback(_: ActionState, d: FormData): Promise<ActionState> {
  const id = text(d, "id");
  if (!UUID.test(id)) return { error: "Geçersiz kayıt." };
  return run("support", () => rpc("admin_update_feedback", { p_id: id, p_status: text(d, "status"), p_note: text(d, "note") }),
    "Kaydedildi.", ["/feedback", "/"]);
}

export async function setMember(_: ActionState, d: FormData): Promise<ActionState> {
  const email = text(d, "email");
  const role = text(d, "role");
  if (!email.includes("@")) return { error: "Geçerli bir e-posta gir." };
  if (role !== "owner" && role !== "support") return { error: "Geçersiz rol." };
  return run("owner", () => rpc("admin_set_member", { p_email: email, p_role: role }), "Ekip güncellendi.", ["/team"]);
}

export async function removeMember(_: ActionState, d: FormData): Promise<ActionState> {
  const user = text(d, "user");
  if (!UUID.test(user)) return { error: "Geçersiz kullanıcı." };
  return run("owner", () => rpc("admin_remove_member", { p_user: user }), "Ekipten çıkarıldı.", ["/team"]);
}

// ---------------------------------------------------------------------
// Ayarlar, tatiller, duyurular (yalnızca sahip)
// ---------------------------------------------------------------------
const VERSION = /^\d+(\.\d+){0,2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** datetime-local (İstanbul saati) → ISO; boşsa null */
const localTime = (v: string) => (v ? `${v}:00+03:00` : null);

export async function updateConfig(_: ActionState, d: FormData): Promise<ActionState> {
  const limit = Number(text(d, "ai_monthly_limit"));
  if (!Number.isInteger(limit) || limit < 0 || limit > 100000) return { error: "Kota 0 ile 100.000 arasında bir tam sayı olmalı." };
  const p: Record<string, unknown> = { ai_monthly_limit: limit, ai_quick_entry_enabled: d.get("ai_quick_entry_enabled") === "on" };
  for (const k of ["min_version_ios", "min_version_android"]) {
    const v = text(d, k);
    if (v && !VERSION.test(v)) return { error: "Sürüm 1.2.3 biçiminde olmalı." };
    p[k] = v;
  }
  for (const k of ["store_url_ios", "store_url_android"]) {
    const v = text(d, k);
    if (v && !v.startsWith("https://")) return { error: "Mağaza bağlantısı https:// ile başlamalı." };
    p[k] = v;
  }
  return run("owner", () => rpc("admin_update_config", { p }), "Ayarlar kaydedildi.", ["/settings", "/system"]);
}

export async function setCountry(_: ActionState, d: FormData): Promise<ActionState> {
  const rate = Number(text(d, "rate").replace(",", "."));
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { error: "Oran %0 ile %100 arasında olmalı." };
  return run("owner", () => rpc("admin_set_country", { p_country: text(d, "country"), p_min_payment_rate: Math.round(rate * 100) / 10000 }),
    "Ülke ayarı kaydedildi.", ["/settings"]);
}

export async function saveHoliday(_: ActionState, d: FormData): Promise<ActionState> {
  const day = text(d, "day");
  const old = text(d, "old_day");
  const kind = text(d, "kind");
  if (!DAY.test(day) || (old && !DAY.test(old))) return { error: "Geçersiz tarih." };
  if (kind !== "full" && kind !== "half") return { error: "Geçersiz tür." };
  return run("owner", () => rpc("admin_save_holiday", {
    p_country: text(d, "country"), p_day: day, p_kind: kind, p_name: text(d, "name"), p_old_day: old || null,
  }), old ? "Tatil güncellendi." : "Tatil eklendi.", ["/holidays"]);
}

export async function deleteHoliday(_: ActionState, d: FormData): Promise<ActionState> {
  const day = text(d, "day");
  if (!DAY.test(day)) return { error: "Geçersiz tarih." };
  return run("owner", () => rpc("admin_delete_holiday", { p_country: text(d, "country"), p_day: day }), "Tatil silindi.", ["/holidays"]);
}

export async function saveAnnouncement(_: ActionState, d: FormData): Promise<ActionState> {
  const id = text(d, "id");
  if (id && !UUID.test(id)) return { error: "Geçersiz kayıt." };
  const platforms = d.getAll("platforms").map(String).filter((p) => ["ios", "android", "web"].includes(p));
  if (!platforms.length) return { error: "En az bir platform seç." };
  const tone = text(d, "tone") === "warning" ? "warning" : "info";
  const pick = (prefix: string) => Object.fromEntries(["tr", "en"].map((l) => [l, text(d, `${prefix}_${l}`)]));
  return run("owner", () => rpc("admin_save_announcement", {
    p_id: id || null, p_title: pick("title"), p_body: pick("body"), p_tone: tone, p_platforms: platforms,
    p_starts_at: localTime(text(d, "starts_at")), p_ends_at: localTime(text(d, "ends_at")), p_active: d.get("active") === "on",
  }), "Duyuru kaydedildi.", ["/announcements"]);
}

export async function deleteAnnouncement(_: ActionState, d: FormData): Promise<ActionState> {
  const id = text(d, "id");
  if (!UUID.test(id)) return { error: "Geçersiz kayıt." };
  return run("owner", () => rpc("admin_delete_announcement", { p_id: id }), "Duyuru silindi.", ["/announcements"]);
}

// ---------------------------------------------------------------------
// Toplu bildirim (yalnızca sahip). Doğrudan çağrılır (form sıfırlanmasın diye form action'ı değil).
// ---------------------------------------------------------------------
const LOCALES = ["tr", "en", "de", "fr", "it", "es", "pt", "ru", "zh", "ar"];

export type PushInput = {
  title: Record<string, string>; body: Record<string, string>;
  languages: string[]; plan: string; platforms: string[]; test: boolean;
};

export async function sendPush(input: PushInput): Promise<ActionState> {
  const languages = input.languages.filter((l) => LOCALES.includes(l));
  const platforms = input.platforms.filter((p) => p === "ios" || p === "android");
  const plan = ["all", "pro", "free"].includes(input.plan) ? input.plan : "all";
  const pick = (m: Record<string, string>) => Object.fromEntries(["tr", "en"].map((l) => [l, String(m[l] ?? "").trim()]));
  let res: { users: number; tokens: number } | null = null;
  const state = await run("owner", async () => {
    res = await rpc("admin_send_push", {
      p_title: pick(input.title), p_body: pick(input.body), p_languages: languages, p_plan: plan, p_platforms: platforms, p_test: input.test,
    });
  }, "", ["/push"]);
  if (state?.error || !res) return state;
  const r = res as { users: number; tokens: number };
  return { ok: input.test ? `Deneme ${r.tokens} cihazına gönderildi.` : `${r.users} kişiye (${r.tokens} cihaz) gönderildi.` };
}

// ---------------------------------------------------------------- bankalar

/** Takma adlar uygulamadaki gibi sadeleştirilir: "Yapı Kredi" → "yapi kredi" */
const foldAlias = (v: string) =>
  v.toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşüâîû]/g, (ch) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" })[ch] ?? ch)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const BANK_CODE = /^[a-z0-9]{2,30}$/;

export async function saveBank(_: ActionState, d: FormData): Promise<ActionState> {
  const isNew = text(d, "is_new") === "1";
  const code = text(d, "code").toLowerCase();
  if (!BANK_CODE.test(code)) return { error: "Kod 2–30 küçük harf ya da rakam olmalı (ör. garanti)." };
  const aliases = [...new Set(text(d, "aliases").split(/[,\n]/).map(foldAlias).filter(Boolean))];
  const sort = Number(text(d, "sort_order") || "0");
  if (!Number.isInteger(sort)) return { error: "Sıra tam sayı olmalı." };
  return run("owner", () => rpc("admin_save_bank", {
    p_code: code, p_name: text(d, "name"), p_initials: text(d, "initials"), p_color: text(d, "color"), p_ink: text(d, "ink"),
    p_eft_code: text(d, "eft_code") || null, p_aliases: aliases, p_sort_order: sort, p_is_new: isNew,
  }), isNew ? "Banka eklendi." : "Banka kaydedildi.", ["/banks"]);
}

const LOGO_TYPES: Record<string, string> = { "image/png": "png", "image/webp": "webp" };

/** Logo önce depoya yüklenir, sonra bankaya bağlanır; eski dosya silinir */
export async function uploadBankLogo(_: ActionState, d: FormData): Promise<ActionState> {
  await requireAdmin("owner");
  const code = text(d, "code");
  const file = d.get("logo");
  if (!BANK_CODE.test(code)) return { error: "Geçersiz banka." };
  if (!(file instanceof File) || !file.size) return { error: "Bir PNG ya da WebP dosyası seç." };
  const ext = LOGO_TYPES[file.type];
  if (!ext) return { error: "Yalnızca PNG ya da WebP yüklenebilir." };
  if (file.size > 256 * 1024) return { error: "Dosya en fazla 256 KB olabilir." };
  const { supabase } = await getSession();
  const path = `${code}-${Date.now()}.${ext}`;
  const up = await supabase.storage.from(BANK_LOGO_BUCKET).upload(path, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (up.error) return { error: `Yükleme başarısız: ${up.error.message}` };
  try {
    const old = await rpc<string | null>("admin_set_bank_logo", { p_code: code, p_path: path });
    if (old) await supabase.storage.from(BANK_LOGO_BUCKET).remove([old]);
  } catch (e) {
    await supabase.storage.from(BANK_LOGO_BUCKET).remove([path]);
    return { error: errorMessage(e) };
  }
  revalidatePath("/banks");
  return { ok: "Logo yüklendi." };
}

export async function removeBankLogo(_: ActionState, d: FormData): Promise<ActionState> {
  const code = text(d, "code");
  if (!BANK_CODE.test(code)) return { error: "Geçersiz banka." };
  return run("owner", async () => {
    const old = await rpc<string | null>("admin_set_bank_logo", { p_code: code, p_path: null });
    if (old) await (await getSession()).supabase.storage.from(BANK_LOGO_BUCKET).remove([old]);
  }, "Logo kaldırıldı; baş harfler gösterilecek.", ["/banks"]);
}

export async function deleteBank(_: ActionState, d: FormData): Promise<ActionState> {
  const code = text(d, "code");
  if (!BANK_CODE.test(code)) return { error: "Geçersiz banka." };
  return run("owner", async () => {
    const logo = await rpc<string | null>("admin_delete_bank", { p_code: code });
    if (logo) await (await getSession()).supabase.storage.from(BANK_LOGO_BUCKET).remove([logo]);
  }, "Banka silindi.", ["/banks"]);
}
