import {
  fetchAccounts, fetchArchived, fetchCards, fetchCategoryTree, fetchMembers, fetchSavedFilters, fetchTransactionComparison, fetchTransactionList, fetchTransactionSummary,
  fetchTransactionTrend, fetchParties, fetchTransfer, fetchTransferTargets, filterFromQuery, occurrenceOf, pctChange,
  filterToQuery, groupByDay, presetRange, TRANSACTION_PAGE, transactionNote, transactionTitle, transferEditTargets,
} from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { FormDrawer } from "@/components/form-drawer";
import { PageShell } from "@/components/page-shell";
import { getAccount } from "@/lib/account";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { editsInPanel, transactionEditHref } from "@/lib/transaction-link";
import { getI18n } from "@/i18n/server";

import { OccurrenceActions } from "../recurring/occurrence-actions";
import { TransactionFilters, type FilterChoices } from "./filters";
import { RemoveButton } from "./remove-button";
import { SavedFilters } from "./saved-filters";
import { TransferEditForm } from "./transfer-edit-form";
import { TrendChart } from "./trend-chart";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.transactions")} · Savoop` };
}

export default async function TransactionsPage({ searchParams }: PageProps<"/[lang]/transactions">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/transactions" title={t("nav.transactions")} eyebrow={t("transactions.eyebrow")}>
      <Transactions searchParams={searchParams} />
    </PageShell>
  );
}

async function Transactions({ searchParams }: { searchParams: PageProps<"/[lang]/transactions">["searchParams"] }) {
  const params = await searchParams;
  const filter = filterFromQuery(params);
  const shown = Math.min(Math.max(Number(params.adet) || TRANSACTION_PAGE, TRANSACTION_PAGE), 1000);
  const { supabase, budget } = await requireBudget();
  const { t, f } = await getI18n();
  const today = todayISO();
  const range = presetRange(filter, budget.period_start_day, today);
  const [rows, summary, trend, prev, accounts, cards, cats, members, saved, me, archived, parties] = await Promise.all([
    fetchTransactionList(supabase, budget.id, filter, budget.period_start_day, today, 0, shown),
    fetchTransactionSummary(supabase, budget.id, filter, budget.period_start_day, today),
    fetchTransactionTrend(supabase, budget.id, filter, budget.period_start_day, today),
    fetchTransactionComparison(supabase, budget.id, filter, budget.period_start_day, today),
    fetchAccounts(supabase, budget.id, today), fetchCards(supabase, budget.id),
    fetchCategoryTree(supabase, budget.id), fetchMembers(supabase, budget.id).catch(() => []),
    fetchSavedFilters(supabase, budget.id).catch(() => []), getAccount(), fetchArchived(supabase, budget.id), fetchParties(supabase, budget.id, today),
  ]);
  const names = new Map(cats.map((c) => [c.id, c.name]));
  const choices: FilterChoices = {
    accounts: [...accounts.map((a) => ({ id: a.id, name: a.name })), ...cards.map((k) => ({ id: k.id, name: k.name })), ...parties.map((k) => ({ id: k.id, name: k.name })), ...archived.map((k) => ({ id: k.id, name: `${k.name} (${t("accounts.archived")})` }))],
    categories: cats.map((c) => ({ id: c.id, kind: c.kind, name: c.parent_id ? `${names.get(c.parent_id)} › ${c.name}` : c.name })),
    members: members.map((m) => ({ id: m.user_id, name: m.name })),
  };
  const net = summary.income - summary.expense;
  const maxCat = Math.max(1, ...summary.byCategory.map((c) => c.amount));
  const topCats = summary.byCategory.slice(0, 8);
  const restCats = summary.byCategory.slice(8).reduce((s, c) => s + c.amount, 0);
  const query = filterToQuery(filter);
  const withQuery = (extra: Record<string, string>) => `?${new URLSearchParams({ ...query, ...extra }).toString()}`;
  // düzenleme paneli açılıp kapanırken filtre ve gösterilen satır sayısı korunur
  const listQuery = shown > TRANSACTION_PAGE ? { ...query, adet: String(shown) } : query;
  const closeHref = `/transactions${withQuery(listQuery)}`;
  const editing = rows.find((r) => r.id === params.duzenle && editsInPanel(r));
  const occurrence = editing ? occurrenceOf(editing) : null;
  const transfer = editing && !occurrence
    ? await Promise.all([fetchTransfer(supabase, editing.id), fetchTransferTargets(supabase, budget.id, today)]) : null;
  const showMembers = choices.members.length > 1;

  return (
    <>
      {editing ? (
        <FormDrawer key={editing.id} closeHref={closeHref} label={t("common.editTitle", { name: transactionTitle(editing, t) })}>
          {transfer ? (
            <TransferEditForm record={transfer[0]} targets={transferEditTargets(transfer[0], editing.counter_account ?? "", transfer[1])} closeHref={closeHref} />
          ) : occurrence ? (
            <>
              <h2 className="text-sm font-semibold">{t("common.editTitle", { name: occurrence.name })}</h2>
              <p className="text-sm text-muted">{f.shortDate(editing.occurred_on)} · {transactionNote(editing, t, showMembers)}</p>
              <OccurrenceActions o={occurrence} closeHref={closeHref} />
            </>
          ) : null}
        </FormDrawer>
      ) : null}
      <TransactionFilters filter={filter} choices={choices} from={range.from} to={range.to} />
      <SavedFilters budgetId={budget.id} filter={filter} saved={saved} isPro={me.isPro} count={summary.count} />

      <section aria-label={t("nav.home")} className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-semibold">
            {range.from || range.to ? `${range.from ? f.shortDate(range.from) : "…"} – ${range.to ? f.shortDate(range.to) : "…"}` : t("transactions.allTime")}
          </h2>
          <span className="text-xs text-muted">{t("transactions.count", { count: summary.count })}</span>
        </div>
        <dl className="grid grid-cols-3 gap-3">
          <div><dt className="text-xs text-muted">{t("transactions.expense")}</dt><dd className="font-display text-xl font-semibold tabular-nums">{f.money(summary.expense)}</dd></div>
          <div><dt className="text-xs text-muted">{t("recurring.kind.income")}</dt><dd className="font-display text-xl font-semibold tabular-nums text-primary">{f.money(summary.income)}</dd></div>
          <div><dt className="text-xs text-muted">{t("transactions.net")}</dt>
            <dd className={`font-display text-xl font-semibold tabular-nums ${net >= 0 ? "text-primary" : "text-accent-text"}`}>{net >= 0 ? "+" : "−"}{f.money(Math.abs(net))}</dd></div>
        </dl>
        {summary.transfers ? <p className="text-xs text-muted">{t("transactions.transfersNote", { amount: f.money(summary.transfers) })}</p> : null}
        {prev ? (() => {
          const items = [
            { label: t("transactions.expense"), pct: pctChange(summary.expense, prev.expense), before: prev.expense, goodWhenUp: false },
            { label: t("recurring.kind.income"), pct: pctChange(summary.income, prev.income), before: prev.income, goodWhenUp: true },
          ].filter((x) => x.pct != null);
          return items.length ? (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted">{t("transactions.vsPrevious", { from: f.shortDate(prev.from), to: f.shortDate(prev.to) })}</span>
              <div className="flex flex-wrap gap-2">
                {items.map((x) => {
                  const good = x.pct === 0 ? null : (x.pct! > 0) === x.goodWhenUp;
                  return (
                    <span key={x.label} className={`rounded-full px-3 py-1 text-xs ${good == null ? "bg-surface-alt text-muted" : good ? "bg-primary-soft text-primary-strong" : "bg-accent-soft text-accent-text"}`}>
                      {x.label} {x.pct! > 0 ? "▲" : x.pct === 0 ? "=" : "▼"} {f.percent(Math.abs(x.pct!) / 100)} · {t("transactions.before", { amount: f.money(x.before) })}
                    </span>
                  );
                })}
              </div>
            </div>
          ) : null;
        })() : null}
        <TrendChart bucket={trend.bucket} points={trend.points} />
        {topCats.length ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t("transactions.byCategory")}</h3>
            <ul className="flex flex-col gap-2">
              {topCats.map((c) => {
                const pct = Math.round((c.amount / Math.max(summary.expense, 1)) * 100);
                const label = (
                  <>
                    <span className="flex items-baseline justify-between gap-3 text-sm">
                      <span>{c.name}</span>
                      <span className="tabular-nums text-muted"><span className="text-ink">{f.money(c.amount)}</span> · {f.percent(pct / 100)}</span>
                    </span>
                    <span aria-hidden className="block h-2 rounded-full bg-surface-alt">
                      <span className="block h-2 rounded-[4px] bg-primary" style={{ width: `${(c.amount / maxCat) * 100}%` }} />
                    </span>
                  </>
                );
                return (
                  <li key={c.categoryId ?? "none"}>
                    {c.categoryId ? (
                      <Link href={`/transactions${withQuery({ kat: c.categoryId })}`} title={t("transactions.only", { name: c.name })} className="flex flex-col gap-1 rounded-lg hover:opacity-80">{label}</Link>
                    ) : <span className="flex flex-col gap-1">{label}</span>}
                  </li>
                );
              })}
            </ul>
            {restCats > 0 ? <p className="text-xs text-muted">{t("transactions.otherCategories", { amount: f.money(restCats) })}</p> : null}
          </div>
        ) : null}
        {summary.byAccount.length > 1 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t("transactions.byAccount")}</h3>
            <ul className="flex flex-col divide-y divide-line">
              {summary.byAccount.map((a) => (
                <li key={a.accountId}>
                  <Link href={`/transactions${withQuery({ hesap: a.accountId })}`} title={t("transactions.only", { name: a.name })}
                    className="flex items-baseline justify-between gap-3 py-1.5 text-sm hover:opacity-80">
                    <span>{a.name}{a.kind === "credit_card" ? <span className="text-xs text-muted"> · {t("transactions.cardLower")}</span> : null}</span>
                    <span className="tabular-nums text-muted"><span className="text-ink">{f.money(a.amount)}</span> · {f.percent(a.amount / Math.max(summary.expense, 1))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {!rows.length ? (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">{t("transactions.empty")}</p>
      ) : null}

      {groupByDay(rows).map((g) => (
        <section key={g.date} aria-label={`${f.shortDate(g.date)} ${f.weekday(g.date)}`} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between px-1">
            <h3 className="text-sm font-semibold">{f.shortDate(g.date)} <span className="font-normal text-muted">{f.weekday(g.date)}</span></h3>
            {g.net ? <span className={`text-xs tabular-nums ${g.net > 0 ? "text-primary" : "text-muted"}`}>{g.net > 0 ? "+" : "−"}{f.money(Math.abs(g.net))}</span> : null}
          </div>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface px-5">
            {g.rows.map((r) => {
              const sign = r.kind === "expense" ? "−" : r.kind === "income" || r.kind === "refund" ? "+" : "";
              const tint = r.kind === "expense" ? "" : r.kind === "income" || r.kind === "refund" ? "text-primary" : "text-muted";
              return (
                <li key={r.id} className="flex items-center gap-3 py-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-semibold">{transactionTitle(r, t)}</span>
                    <span className="truncate text-xs text-muted">{transactionNote(r, t, showMembers)}</span>
                  </span>
                  <span className={`flex flex-col items-end text-sm font-semibold tabular-nums ${tint}`}>
                    {sign}{f.money(r.amount_base)}
                    {r.currency !== "TRY" ? <span className="text-xs font-normal text-muted">{f.money(r.amount, r.currency)}</span> : null}
                  </span>
                  <span className="flex flex-col items-end sm:min-w-32 sm:flex-row sm:justify-end">
                    <Link href={transactionEditHref(r, listQuery)} scroll={!editsInPanel(r)} aria-label={`${transactionTitle(r, t)}: ${t("common.edit")}`}
                      className="min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline">{t("common.edit")}</Link>
                    <RemoveButton row={r} />
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {rows.length < summary.count ? (
        <Link href={`/transactions${withQuery({ adet: String(shown + TRANSACTION_PAGE) })}`} scroll={false}
          className="flex min-h-11 items-center justify-center rounded-2xl border border-line text-sm font-semibold text-primary hover:bg-surface">
          {t("transactions.showMore", { count: summary.count - rows.length })}
        </Link>
      ) : null}
    </>
  );
}
