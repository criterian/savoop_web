// Savoop Pro: doğal dille hızlı giriş.
// "Dün Migros'ta 850 TL, Bonus'la" → { tür, tutar, hesap, kategori, tarih, saat, not } taslağı.
// Hiçbir şey kaydedilmez; uygulama taslağı formda açar, kullanıcı kontrol edip kaydeder.
//
// Sunucuda gereken ortam değişkenleri: ANTHROPIC_API_KEY (Edge Functions servisine),
// SUPABASE_URL ve SUPABASE_ANON_KEY (Supabase bunları kendisi verir).
import Anthropic from "npm:@anthropic-ai/sdk@1.16.0";
import { betaZodOutputFormat } from "npm:@anthropic-ai/sdk@1.16.0/helpers/beta/zod";
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { z } from "npm:zod@4.6.7";

const MODEL = "claude-opus-5-5";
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

// Sabit talimat: önbelleğe uygun olsun diye kişisel veri içermez
const SYSTEM = `Sen Savoop adlı kişisel bütçe uygulamasının hızlı giriş yardımcısısın.
Kullanıcının yazdığı kısa Türkçe metinden TEK bir hesap hareketi taslağı çıkarırsın: bir harcama ya da tek seferlik bir gelir.
Taslak kaydedilmez; kullanıcı formda kontrol edip kaydeder. Emin olmadığın alanı boş (null) bırak, uydurma.

Kurallar:
- kind: Para çıktıysa "expense", para girdiyse (ikramiye, prim, satış, hediye, serbest iş ödemesi, faiz dışı tek seferlik gelir) "income". Belirsizse "expense".
- amount: Türk yazımını çöz: "1.250,50" = 1250.5, "2,5 bin" ya da "2.5k" = 2500, "850 lira/TL/₺" = 850. Tutar yoksa null.
- account: Yalnızca listedeki referanslardan seç. Kart ya da hesap adı, bankası ya da takma adı geçiyorsa (ör. "Bonus'la", "Maximiles", "nakit", "cüzdandan") onu seç.
  Sadece "kartla" denip tek kredi kartı varsa onu seç; birden çok kart varsa null. Hiç belirtilmemişse null (uygulama varsayılan hesabı kullanır).
  Gelir kredi kartına yazılamaz; gelirde kart seçme.
- category: Hareketin türüne uygun listeden (gider için gider, gelir için gelir kategorisi) en yakın olanı seç.
  Bütçenin geçmiş örnekleri kullanıcının alışkanlığını gösterir; aynı ya da benzer yer/ürün için önce onlara uy. Makul bir eşleşme yoksa null.
- occurred_on: YYYY-AA-GG. Göreli ifadeleri verilen bugüne göre çöz ("dün", "önceki gün", "geçen cuma", "3 gün önce", "ayın 5'i").
  Tarih yoksa bugün.
- occurred_time: SS:DD, yalnızca saat açıkça söylenmişse ("14.30'da", "sabah 9'da"). Yoksa null.
- description: Kısa not: yer ya da ne alındığı ("Migros", "Kahve", "Eski telefon satışı"). Tam cümle yazma; metinde yoksa null.
- question: Metin bir para hareketi değilse ya da tutar anlaşılmıyorsa kullanıcıya tek kısa Türkçe soru/uyarı yaz; aksi halde null.
  İade, transfer, kart borcu ödemesi, taksitli alışveriş ya da borç verme gibi başka işlemler için: hareketi çıkarma, question alanında bunun uygulamada hangi bölümden yapılacağını söyle
  (iade: ilgili harcamanın üzerinden "İade al"; transfer ve kart ödemesi: "Transfer / ödeme"; taksit: "Taksitli alışveriş"; borç: "Borç verdim / aldım").`;

const ref = (prefix: string, i: number) => `${prefix}${i + 1}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  if (!Deno.env.get("ANTHROPIC_API_KEY")) return reply(503, { error: "not_configured" });

  let body: { budget_id?: string; text?: string; today?: string; now?: string };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "bad_request" });
  }
  const text = (body.text ?? "").trim().slice(0, MAX_TEXT);
  const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "") ? body.today! : new Date().toISOString().slice(0, 10);
  const now = /^\d{2}:\d{2}$/.test(body.now ?? "") ? body.now! : null;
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
    question: z.string().nullable(),
  });

  const context = {
    bugun: today,
    simdi: now,
    hesaplar: accounts.map((a) => ({
      ref: a.ref, ad: a.name, tur: a.kind === "credit_card" ? "kredi kartı" : a.kind === "cash" ? "nakit" : "banka hesabı",
      para_birimi: a.currency, varsayilan: a.is_default,
    })),
    kategoriler: categories.map((c) => ({ ref: c.ref, tur: c.kind === "income" ? "gelir" : "gider", ad: c.name })),
    gecmis_ornekler: ctx.examples
      .filter((e) => catRef.has(e.category_id))
      .map((e) => ({ metin: e.text, kategori: catRef.get(e.category_id) })),
  };

  const client = new Anthropic();
  let draft: z.infer<typeof Draft>;
  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 4096,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(Draft) },
      system: SYSTEM,
      messages: [{
        role: "user",
        content: `Bütçe bilgisi:\n${JSON.stringify(context)}\n\nKullanıcının yazdığı metin:\n${text}`,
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
    question: draft.question?.trim() || null,
    remaining: ctx.remaining,
  });
});
