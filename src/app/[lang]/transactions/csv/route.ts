import { defaultLocale, exportFileName, isLocale, fetchAllTransactions, fetchMembers, filterFromQuery, presetRange, transactionsCsv } from "@savoop/core";
import type { NextRequest } from "next/server";

import { getAccount } from "@/lib/account";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { i18nFor } from "@/i18n/server";

/** Pro: İşlemler ekranındaki filtreyle bütün işlemler, Excel'de açılan CSV olarak */
export async function GET(request: NextRequest, ctx: RouteContext<"/[lang]/transactions/csv">) {
  const { lang } = await ctx.params;
  const { t, f } = await i18nFor(isLocale(lang) ? lang : defaultLocale);
  const me = await getAccount();
  if (!me.isPro) return new Response(t("transactions.csv.proRequired"), { status: 403 });
  const { supabase, budget } = await requireBudget();
  const filter = filterFromQuery(Object.fromEntries(request.nextUrl.searchParams));
  const today = todayISO();
  const [rows, members] = await Promise.all([
    fetchAllTransactions(supabase, budget.id, filter, budget.period_start_day, today),
    fetchMembers(supabase, budget.id).catch(() => []),
  ]);
  const range = presetRange(filter, budget.period_start_day, today);
  return new Response(transactionsCsv(rows, { t, f }, { withMember: members.length > 1 }), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(range.from, range.to, t)}"`,
      "Cache-Control": "no-store",
    },
  });
}
