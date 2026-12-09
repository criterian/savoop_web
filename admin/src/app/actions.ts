"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import type { ActionState } from "@/components/action-form";
import { errorMessage, getSession, requireAdmin, rpc } from "@/lib/admin";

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
