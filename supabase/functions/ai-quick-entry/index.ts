// Savoop Pro: doğal dille hızlı giriş.
// "Dün Migros'ta 850 TL, Bonus'la" ya da "Lunch today 32" → { tür, tutar, hesap, kategori, tarih, saat, not } taslağı.
// Metin herhangi bir dilde olabilir; soru ve uyarılar uygulamanın dilinde (lang) yazılır.
// Hiçbir şey kaydedilmez; uygulama taslağı formda açar, kullanıcı kontrol edip kaydeder.
//
// Sunucuda gereken ortam değişkenleri: ANTHROPIC_API_KEY (Edge Functions servisine),
// SUPABASE_URL ve SUPABASE_ANON_KEY (Supabase bunları kendisi verir).
import Anthropic from "npm:@anthropic-ai/sdk@1.16.0";
import { zodOutputFormat } from "npm:@anthropic-ai/sdk@1.16.0/helpers/zod";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { z } from "npm:zod@4.6.7";

// Cümleden alan çıkarmak basit bir iş: hızlı ve ucuz model yeterli
const MODEL = "claude-haiku-5-5";
const MAX_TEXT = 300;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

interface Context {
  remaining: number;
  accounts: { id: string; name: string; kind: string; currency: string; is_default: boolean }[];
  categories: { id: string; kind: "expense" | "income"; name: string }[];
  examples: { text: string; category_id: string }[];
}

// Sabit talimat: önbelleğe uygun olsun diye kişisel veri ve dil içermez (dil kullanıcı mesajında)
const SYSTEM = `You are the quick-entry assistant of Savoop, a personal budgeting app.
From a short text the user typed or said, extract ONE account entry draft: an expense or a one-off income.
The text can be in any language (English, Turkish, German, French, Italian, Spanish, Portuguese, Chinese, Russian, Arabic, …) and may mix languages.
The draft is not saved; the user checks it in a form and saves it. Leave any field you are not sure about empty (null); never invent values.

Rules:
- kind: "expense" if money went out; "income" if money came in (bonus, sale, gift, freelance payment, one-off income other than interest). If unclear, "expense".
- amount: Read the number the way the text's language writes it. Thousands and decimal separators differ: "1.250,50" (tr, de, es, it, pt) and "1,250.50" (en, zh) are both 1250.5; "1 250,50" (fr, ru) too.
  Shorthands: "2,5 bin", "2.5k", "2,5 Tsd.", "2.5千", "2,5 тыс." = 2500; "3万" = 30000. Currency words or signs ("lira", "TL", "₺", "euros", "€", "$") are not part of the number. Arabic-Indic digits count as digits. No amount: null.
- account: Choose only from the listed refs. If a card or account name, its bank or a nickname is mentioned (e.g. "with my Visa", "Bonus'la", "cash", "from my wallet"), choose it.
  If only "by card" is said and there is exactly one credit card, choose it; with several cards, null. Not mentioned: null (the app uses the default account).
  Income cannot go to a credit card; never choose a card for income.
- category: From the list, matching the entry's kind (expense categories for expenses, income categories for income), pick the closest one. Category names may be in a different language than the text: match by meaning.
  The budget's past examples show the user's habits; for the same or a similar place or item follow them first. No reasonable match: null.
- occurred_on: YYYY-MM-DD. Resolve relative expressions against the given today ("yesterday", "the day before yesterday", "last Friday", "3 days ago", "on the 5th"). No date: today.
- occurred_time: HH:MM, only if a time is explicitly said ("at 14.30", "9 in the morning"). Otherwise null.
- description: A short note: the place or what was bought ("Migros", "Coffee", "Old phone sale"), in the language the user wrote it. No full sentences; null if the text has none.
- redirect: If the text is a refund, a transfer between accounts, a credit card payment, an installment purchase, or lending/borrowing money between people, it is not a quick entry:
  set redirect to "refund", "transfer" (transfers and card payments), "installment" or "debt"; the other fields may stay null. Otherwise null.
- question: If the text is not a money movement or the amount cannot be understood, write one short question or note to the user in the reply language given in the message; otherwise null.
  When redirect is set, also write in question one short sentence in the reply language saying which section of the app handles it.`;

const LANG_NAMES: Record<string, string> = {
  en: "English", tr: "Turkish", de: "German", fr: "French", it: "Italian", es: "Spanish",
  pt: "Brazilian Portuguese", zh: "Simplified Chinese", ru: "Russian", ar: "Arabic",
};

const ref = (prefix: string, i: number) => `${prefix}${i + 1}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return reply(503, { error: "not_configured" });

  let body: { budget_id?: string; text?: string; today?: string; now?: string; lang?: string };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "bad_request" });
  }
  const text = (body.text ?? "").trim().slice(0, MAX_TEXT);
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "") ? body.today! : new Date().toISOString().slice(0, 10);
  const now = /^\d{2}:\d{2}$/.test(body.now ?? "") ? body.now! : null;
  // Eski istemciler dil göndermez: onlar yalnızca Türkçeydi
  const lang = body.lang && LANG_NAMES[body.lang] ? body.lang : body.lang ? "en" : "tr";
  if (!body.budget_id || text.length < 2) return reply(400, { error: "bad_request" });

  // Kullanıcının kendi oturumuyla: yetki, Pro ve kota veritabanında denetlenir
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false },
  });
  const { data: ctxData, error: ctxError } = await supabase.rpc("ai_quick_entry_context", { p_budget: body.budget_id });
  if (ctxError) {
    const m = ctxError.message ?? "";
    if (m.includes("pro_required")) return reply(403, { error: "pro_required" });
    if (m.includes("ai_quota_exceeded")) return reply(429, { error: "ai_quota_exceeded" });
    if (m.includes("yetkin yok") || m.includes("oturum yok") || m.toLowerCase().includes("jwt")) return reply(401, { error: "unauthorized" });
    return reply(500, { error: "context_failed" });
  }
  const ctx = ctxData as Context;

  // Modele uzun kimlikler yerine kısa referanslar verilir (a1, c1 …); sonuçta geri çevrilir
  const accounts = ctx.accounts.map((a, i) => ({ ...a, ref: ref("a", i) }));
  const categories = ctx.categories.map((c, i) => ({ ...c, ref: ref("c", i) }));
  const catRef = new Map(categories.map((c) => [c.id, c.ref]));
  const nullableEnum = (refs: string[]) => (refs.length ? z.enum(refs as [string, ...string[]]).nullable() : z.null());

  const Draft = z.object({
    kind: z.enum(["expense", "income"]),
    amount: z.number().nullable(),
    account: nullableEnum(accounts.map((a) => a.ref)),
    category: nullableEnum(categories.map((c) => c.ref)),
    occurred_on: z.string().nullable(),
    occurred_time: z.string().nullable(),
    description: z.string().nullable(),
    redirect: z.enum(["refund", "transfer", "installment", "debt"]).nullable(),
    question: z.string().nullable(),
  });

  const context = {
    today,
    now,
    accounts: accounts.map((a) => ({
      ref: a.ref, name: a.name, type: a.kind === "credit_card" ? "credit card" : a.kind === "cash" ? "cash" : "bank account",
      currency: a.currency, default: a.is_default,
    })),
    categories: categories.map((c) => ({ ref: c.ref, kind: c.kind, name: c.name })),
    past_examples: ctx.examples
      .filter((e) => catRef.has(e.category_id))
      .map((e) => ({ text: e.text, category: catRef.get(e.category_id) })),
  };

  const client = new Anthropic();
  let draft: z.infer<typeof Draft>;
  try {
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 4096,
      output_config: { effort: "low", format: zodOutputFormat(Draft) },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: `Reply language for question: ${LANG_NAMES[lang]}\n\nBudget:\n${JSON.stringify(context)}\n\nText the user wrote:\n${text}`,
      }],
    });
    if (response.stop_reason === "refusal") return reply(422, { error: "refused" });
    if (!response.parsed_output) return reply(502, { error: "parse_failed" });
    draft = response.parsed_output;
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return reply(503, { error: "busy" });
    if (e instanceof Anthropic.AuthenticationError) return reply(503, { error: "not_configured" });
    if (e instanceof Anthropic.APIError) return reply(502, { error: "model_error", status: e.status });
    return reply(502, { error: "model_error" });
  }

  // Modelin çıktısı yine de doğrulanır: kimlikler listeden, tarih ve saat biçimli, tutar pozitif
  const account = accounts.find((a) => a.ref === draft.account) ?? null;
  const category = categories.find((c) => c.ref === draft.category && c.kind === draft.kind) ?? null;
  const occurredOn = draft.occurred_on && /^\d{4}-\d{2}-\d{2}$/.test(draft.occurred_on) ? draft.occurred_on : today;
  const occurredTime = draft.occurred_time && /^([01]\d|2[0-3]):[0-5]\d$/.test(draft.occurred_time) ? draft.occurred_time : null;
  const amount = draft.amount != null && draft.amount > 0 ? Math.round(draft.amount * 100) / 100 : null;

  return reply(200, {
    kind: draft.kind,
    amount,
    account_id: draft.kind === "income" && account?.kind === "credit_card" ? null : account?.id ?? null,
    category_id: category?.id ?? null,
    occurred_on: occurredOn,
    occurred_time: occurredTime,
    description: draft.description?.trim() || null,
    redirect: draft.redirect ?? null,
    question: draft.question?.trim() || null,
    remaining: ctx.remaining,
  });
});
