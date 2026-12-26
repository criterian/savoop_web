import {
  budgetPeriod, buildAgenda, cardFloats, cardSnapshots, fetchAccounts, fetchAgendaRows, fetchBanks, fetchCardDebts, fetchCardPayments, fetchCards, fetchCashFlow, fetchDebts,
  fetchHolidays, fetchInstallments, fetchLiquidity, fetchLoans, fetchMarketRates, fetchMyRates, fetchNetWorth, fetchParties, fetchOccurrences, fetchProjection, fetchProjectionItems,
  loanSnapshots, openDebts, openInstallments, fetchRateAlerts, fetchRecentTransactions, fetchStatements,
} from "@savoop/core";
import { Suspense } from "react";

import { AnnouncementBar } from "@/components/announcement-bar";
import { AppBar } from "@/components/app-bar";
import { OverviewBoard } from "@/components/overview-board";
import { QuickAddFab } from "@/components/quick-add-fab";
import { Sidebar } from "@/components/sidebar";
import { getI18n } from "@/i18n/server";
import { getAccount } from "@/lib/account";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";

export default async function OverviewPage() {
  const { t } = await getI18n();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active="/" />
      <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 pb-28 pt-2 md:px-8 md:pb-28 md:pt-3">
        <Suspense fallback={<p className="text-sm text-muted">{t("common.loading")}</p>}>
          <Overview />
        </Suspense>
      </main>
      <QuickAddFab />
    </div>
  );
}

async function Overview() {
  const { supabase, budget } = await requireBudget();
  const i18n = await getI18n();
  const { t, f } = i18n;
  // Not: sunucu saat dilimi; kullanıcı saat dilimi profiles.timezone'dan okunacak.
  const today = todayISO();
  const { start, end } = budgetPeriod(budget.period_start_day, today);
  const [projection, items, upcoming, statements, occurrences, accounts, flow, liquidity, cards, debts, holidays, banks, netWorth, rates, allRates, alerts, recent, loans, installments, me, payments, parties, personalDebts] = await Promise.all([
    fetchProjection(supabase, budget.id, 6, today),
    // eski sunucuda fonksiyon yoksa döküm kredi / abonelik ayrımı olmadan gösterilir
    fetchProjectionItems(supabase, budget.id, 2, today).catch(() => null),
    fetchAgendaRows(supabase, budget.id, today),
    fetchStatements(supabase, budget.id, today),
    fetchOccurrences(supabase, budget.id, today),
    fetchAccounts(supabase, budget.id, today),
    fetchCashFlow(supabase, budget.id, today, 45),
    fetchLiquidity(supabase, budget.id, today),
    fetchCards(supabase, budget.id),
    fetchCardDebts(supabase, budget.id, today),
    // tatiller yüklenemezse yalnızca kart önerisi gizlenir
    fetchHolidays(supabase, budget.country, today).catch(() => null),
    fetchBanks(supabase),
    fetchNetWorth(supabase, budget.id, today),
    fetchMyRates(supabase),
    fetchMarketRates(supabase),
    fetchRateAlerts(supabase).catch(() => []),
    fetchRecentTransactions(supabase, budget.id, budget.period_start_day, today),
    fetchLoans(supabase, budget.id, today),
    fetchInstallments(supabase, budget.id, today),
    getAccount(),
    fetchCardPayments(supabase, budget.id, start, today),
    fetchParties(supabase, budget.id, today),
    fetchDebts(supabase, budget.id),
  ]);

  return (
    <>
      <AppBar eyebrow={t("overview.eyebrow", { budget: budget.name, day: budget.period_start_day })} title={`${f.shortDate(start)} – ${f.shortDate(end)}`} />
      <AnnouncementBar />
      <OverviewBoard i18n={i18n} d={{
        projection, items, accounts, parties, debts: openDebts(personalDebts), flow, liquidity, banks, netWorth, rates, allRates, alerts, isPro: me.isPro, recent, today,
        loans: loanSnapshots(loans), installments: openInstallments(installments),
        agenda: buildAgenda(upcoming, statements, occurrences, today, start, payments, cards),
        cards: cardSnapshots(cards, debts, statements, upcoming),
        floats: holidays && cards.length > 1 ? cardFloats(cards, debts, holidays, today) : [],
      }} />
    </>
  );
}
