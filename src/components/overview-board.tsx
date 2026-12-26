import {
  AGENDA_DAYS, cardDebtTotal, projectionLoad, type AccountRow, type AgendaGroup, type Bank, type CardFloat, type CardSnapshot, type CashFlowRow, type DebtRow, type I18n, type InstallmentRow, type LoanSnapshot,
  type MarketRate, type NetWorth, type PartyRow, type ProjectionItem, type ProjectionRow, type RateAlert, type TransactionListRow, type WatchedRate,
} from "@savoop/core";
import Link from "next/link";

import { Agenda } from "@/components/agenda";
import { BestCard } from "@/components/best-card";
import { alertText, computeAlert } from "@/components/cash-flow";
import { LoadBreakdown } from "@/components/load-breakdown";
import { NetWorthChart } from "@/components/net-worth-chart";
import { AccountsPanel, CardsPanel, DebtsPanel, InstallmentsPanel, LoansPanel, PartiesPanel } from "@/components/overview-lists";
import { RatesCard } from "@/components/rates-card";
import { RecentTransactions } from "@/components/recent-transactions";

export interface OverviewData {
  projection: ProjectionRow[];
  items: ProjectionItem[] | null;
  agenda: AgendaGroup[];
  accounts: AccountRow[];
  liquidity: { balance: number; overdraftLimit: number };
  flow: CashFlowRow[];
  cards: CardSnapshot[];
  parties: PartyRow[];
  debts: DebtRow[];
  loans: { rows: LoanSnapshot[]; total: number };
  installments: { rows: InstallmentRow[]; total: number };
  floats: CardFloat[];
  recent: TransactionListRow[];
  today: string;
  banks: Bank[];
  netWorth: NetWorth;
  rates: WatchedRate[];
  allRates: MarketRate[];
  alerts: RateAlert[];
  isPro: boolean;
}

/** Özetin tamamı: üstte varsa bakiye uyarısı ve dört ana rakam, solda takvim ve yük, sağda kart önerisi, hesaplar, kartlar, cariler, borç / alacak, taksitler ve krediler */
export function OverviewBoard({ d, i18n }: { d: OverviewData; i18n: I18n }) {
  const { t, f } = i18n;
  const p = d.projection[0];
  const load = projectionLoad(p);
  const nextLoad = d.projection[1] ? projectionLoad(d.projection[1]) : 0;
  const income = p.income + p.planned_income;
  const { balance, overdraftLimit } = d.liquidity;
  const warning = alertText(computeAlert(d.flow, balance, overdraftLimit), overdraftLimit, i18n);
  const cardDebt = cardDebtTotal(d.cards);

  return (
    <>
      {warning ? (
        <Link href="/accounts?g=akis" role="alert" className="flex items-center gap-3 rounded-2xl border border-accent bg-accent-soft px-5 py-3 text-sm text-accent-text">
          <span className="flex-1">{warning}</span>
          <span aria-hidden className="rtl:rotate-180">›</span>
        </Link>
      ) : null}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4 xl:gap-4" aria-label={t("overview.periodSummary")}>
        <Tile href="/projection" label={t("overview.net")} value={f.money(p.net)} sub={income || load ? `${t("overview.income")} ${f.money(income)}` : undefined} hero />
        <Tile href="/projection" label={t("overview.load")} value={f.money(load)} sub={nextLoad > 0 ? t("overview.loadNext", { amount: f.money(nextLoad) }) : undefined} />
        <Tile href="/accounts" label={t("cashFlow.inAccounts")} value={f.money(balance)} negative={balance < 0} sub={t("overview.accountCount", { count: d.accounts.length })} />
        <Tile href="/cards" label={t("netWorth.part.cards")} value={f.money(cardDebt)} sub={t("cards.count", { count: d.cards.length })} />
      </section>

      {load === 0 && income === 0 ? <Start i18n={i18n} /> : null}

      {/* Telefonda tek sütun: takvim, kart önerisi, hesaplar, kartlar, cariler, borç / alacak, taksitler, krediler, en sonda yük dökümü */}
      <div className="flex flex-col gap-5 xl:grid xl:grid-cols-[1.3fr_1fr] xl:items-start">
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-5">
          <Agenda groups={d.agenda} days={AGENDA_DAYS} i18n={i18n} />
          {load > 0 || nextLoad > 0 ? <div className="order-1"><LoadBreakdown rows={d.projection.slice(0, 2)} items={d.items} i18n={i18n} /></div> : null}
          <div className="order-1"><NextPeriods rows={d.projection} i18n={i18n} /></div>
        </div>
        <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-5">
          <BestCard floats={d.floats} banks={d.banks} i18n={i18n} />
          <AccountsPanel accounts={d.accounts} balance={balance} banks={d.banks} i18n={i18n} />
          <CardsPanel cards={d.cards} total={cardDebt} banks={d.banks} i18n={i18n} />
          <PartiesPanel parties={d.parties} i18n={i18n} />
          <DebtsPanel debts={d.debts} i18n={i18n} />
          <InstallmentsPanel plans={d.installments.rows} total={d.installments.total} cards={d.cards} banks={d.banks} i18n={i18n} />
          <LoansPanel loans={d.loans.rows} total={d.loans.total} banks={d.banks} i18n={i18n} />
        </div>
      </div>

      <RecentTransactions rows={d.recent} i18n={i18n} />
      <NetWorthChart nw={d.netWorth} />
      <RatesCard rates={d.rates} all={d.allRates} alerts={d.alerts} isPro={d.isPro} />
    </>
  );
}

function Tile({ href, label, value, sub, negative, hero }: { href: string; label: string; value: string; sub?: string; negative?: boolean; hero?: boolean }) {
  return (
    <Link href={href} className={`flex min-w-0 flex-col gap-1 rounded-2xl border p-4 transition md:p-5 ${hero ? "border-hero bg-hero text-white hover:brightness-110" : "border-line bg-surface hover:bg-surface-alt"}`}>
      <span className={`text-xs md:text-sm ${hero ? "text-hero-muted" : "text-muted"}`}>{label}</span>
      <span className={`font-display text-lg font-semibold tabular-nums sm:text-2xl ${negative ? "text-accent-text" : ""}`}>{value}</span>
      {sub ? <span className={`text-xs tabular-nums ${hero ? "text-hero-muted" : "text-muted"}`}>{sub}</span> : null}
    </Link>
  );
}

function Start({ i18n: { t } }: { i18n: I18n }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{t("overview.startTitle")}</h2>
      <p className="text-sm text-muted">{t("overview.startBody")}</p>
      <div className="flex flex-wrap gap-2">
        {[
          { label: t("overview.start.income"), href: "/income?yeni=gelir#duzenle" },
          { label: t("overview.start.card"), href: "/cards?yeni=1#duzenle" },
          { label: t("overview.start.fixed"), href: "/recurring?yeni=sabit#duzenle" },
          { label: t("overview.start.bill"), href: "/recurring?yeni=fatura#duzenle" },
        ].map((d) => (
          <a key={d.href} href={d.href} className="flex min-h-10 items-center rounded-full bg-primary-soft px-4 text-sm font-semibold text-primary-strong">+ {d.label}</a>
        ))}
      </div>
    </section>
  );
}

function NextPeriods({ rows, i18n: { t, f } }: { rows: ProjectionRow[]; i18n: I18n }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income + r.planned_income, r.income + r.planned_income - r.net)));
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <h2 className="flex items-baseline justify-between gap-3 text-sm font-semibold">
        {t("overview.nextPeriods")}
        <Link href="/projection" className="text-xs font-semibold text-primary underline-offset-2 hover:underline">{t("overview.seeAll")}</Link>
      </h2>
      <ul className="flex flex-col gap-4">
        {rows.map((r) => {
          const l = projectionLoad(r) - r.planned_expense;
          return (
            <li key={r.period_start} className="flex flex-col gap-1.5">
              <div className="flex justify-between text-sm">
                <span>{f.shortDate(r.period_start)} – {f.shortDate(r.period_end)}</span>
                <span className={`font-semibold tabular-nums ${r.net < 0 ? "text-accent-text" : "text-primary"}`}>{f.money(r.net)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-alt">
                <div className="h-2 rounded-full bg-primary-strong" style={{ width: `${Math.min(l / max, 1) * 100}%` }} />
              </div>
              <span className="text-xs text-muted tabular-nums">{t("overview.periodLine", { load: f.money(l), income: f.money(r.income) })}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
