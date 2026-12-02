import { exportFileName, fetchAllTransactions, fetchMembers, filterFromQuery, presetRange, transactionsCsv } from "@savoop/core";
import type { NextRequest } from "next/server";

import { getAccount } from "@/lib/account";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";

/** Pro: İşlemler ekranındaki filtreyle bütün işlemler, Excel'de açılan CSV olarak */
export async function GET(request: NextRequest) {
  const me = await getAccount();
  if (!me.isPro) return new Response("CSV dışa aktarma Pro üyelikte.", { status: 403 });
  const { supabase, budget } = await requireBudget();
  const filter = filterFromQuery(Object.fromEntries(request.nextUrl.searchParams));
  const today = todayISO();
  const [rows, members] = await Promise.all([
    fetchAllTransactions(supabase, budget.id, filter, budget.period_start_day, today),
    fetchMembers(supabase, budget.id).catch(() => []),
  ]);
  const range = presetRange(filter, budget.period_start_day, today);
  return new Response(transactionsCsv(rows, { withMember: members.length > 1 }), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(range.from, range.to)}"`,
      "Cache-Control": "no-store",
    },
  });
}
