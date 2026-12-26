import { bankBadge, cardDebtSplit, cardLimitInfo, fetchAccounts, fetchArchived, fetchBanks, fetchCardBalance, fetchCardDebts, fetchCards, fetchStatements, statementPhaseKey } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";

import { AccountMore } from "@/components/account-more";
import { ArchivedAccounts } from "@/components/archived-accounts";
import { BankBadge } from "@/components/bank-badge";
import { cardFace, faceButton, FaceTag } from "@/components/card-face";
import { DefHead, MovementHint } from "@/components/def-head";
import { DefTabs } from "@/components/def-tabs";
import { FormDrawer } from "@/components/form-drawer";
import { PageShell } from "@/components/page-shell";
import { ReorderForm } from "@/components/reorder-form";
import { requireBudget } from "@/lib/data";
import { todayISO } from "@/lib/format";

import { CardForm } from "./card-form";
import { StatementActions } from "./statement-actions";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.cards")} · Savoop` };
}

export default async function CardsPage({ searchParams }: PageProps<"/[lang]/cards">) {
  const { t } = await getI18n();
  return (
    <PageShell active="/cards" title={t("cards.title")}>
      <Cards searchParams={searchParams} />
    </PageShell>
  );
}

async function Cards({ searchParams }: { searchParams: PageProps<"/[lang]/cards">["searchParams"] }) {
  const { edit, yeni, g, sirala } = await searchParams;
  const stTab = g === "ekstre";
  const { supabase, budget } = await requireBudget();
  const { t, f } = await getI18n();
  const today = todayISO();
  const [cards, statements, accounts, banks, debts, archived] = await Promise.all([
    fetchCards(supabase, budget.id), fetchStatements(supabase, budget.id, today), fetchAccounts(supabase, budget.id, today), fetchBanks(supabase),
    fetchCardDebts(supabase, budget.id, today), fetchArchived(supabase, budget.id),
  ]);
  const editing = cards.find((c) => c.id === edit) ?? null;
  const balance = editing ? await fetchCardBalance(supabase, editing.id) : null;
  return (
    <>
      <DefTabs label={t("common.viewTabs")} tabs={[
        { href: "/cards", label: t("cards.title"), count: cards.length, active: !stTab },
        { href: "?g=ekstre", label: t("cards.statements"), count: statements.length, active: stTab },
      ]} />
      {stTab ? null : (
      <section className="rounded-2xl border border-line bg-surface p-5">
        <DefHead title={t("cards.title")} addLabel={t("cards.add")} addHref="?yeni=1" action={cards.length > 1 ? { label: t("accounts.reorder"), href: "?sirala=1" } : undefined}
          meta={cards.length ? t("cards.count", { count: cards.length }) : t("cards.empty")} />
      </section>
      )}
      {editing || yeni ? (
        <FormDrawer closeHref="/cards" label={editing ? t("common.editTitle", { name: editing.name }) : t("cards.add")}>
          <CardForm key={editing?.id ?? "new"} budgetId={budget.id} editing={editing} balance={balance} banks={banks} cards={cards} />
        </FormDrawer>
      ) : null}
      {!stTab && cards.length ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {cards.map((c, i) => {
            const lim = cardLimitInfo(cards, debts, c);
            const owed = cardDebtSplit(debts[c.id]);
            return (
            <li key={c.id} className={`flex flex-col gap-2 rounded-2xl p-5 text-white ${cardFace(i)}`}>
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5">
                  <BankBadge badge={bankBadge(banks, c)} size={32} ring />
                  <span className="font-semibold">{c.name}</span>
                </span>
                {c.last4 ? <span className="shrink-0 text-sm opacity-85">•••• {c.last4}</span> : null}
              </div>
              {c.exclude_from_stats ? <FaceTag>{t("accounts.statsExcluded")}</FaceTag> : null}
              <span className="flex flex-col">
                <span className="text-xs opacity-85">{t("cards.debtTotal")}</span>
                <span className="font-display text-3xl font-semibold tabular-nums">{f.money(owed?.total ?? 0)}</span>
              </span>
              {owed && owed.installments > 0 ? (
                <dl className="grid grid-cols-2 gap-3 rounded-xl bg-white/10 px-3 py-2 tabular-nums">
                  <div>
                    <dt className="text-xs opacity-85">{t("cards.debtInstallments")}</dt>
                    <dd className="font-semibold">{f.money(owed.installments)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs opacity-85">{t("cards.debtOther")}</dt>
                    <dd className="font-semibold">{f.money(owed.other)}</dd>
                  </div>
                </dl>
              ) : null}
              {owed && owed.over > 0 ? <span className="text-xs font-semibold">{t("cards.debtOver", { amount: f.money(owed.over) })}</span> : null}
              <span className="flex flex-col gap-0.5 text-xs tabular-nums opacity-85">
                <span className="flex justify-between gap-3">
                  <span>{lim.cardCount > 1 ? t("cards.limitShared", { cards: t("cards.count", { count: lim.cardCount }) }) : t("cards.limit")}</span>
                  <span>{lim.limit == null ? "—" : f.money(lim.limit)}</span>
                </span>
                {lim.remaining == null ? null : <span>{t("cards.limitRemaining", { amount: f.money(lim.remaining) })}</span>}
              </span>
              <span className="text-xs opacity-85">
                {t("cards.dueLine", { day: f.ordinalDay(c.due_day) })} · {c.statement_day ? t("cards.cutLine", { day: f.ordinalDay(c.statement_day) }) : t("cards.cutDefault")}
              </span>
              <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                <Link href={`/transactions?donem=all&hesap=${c.id}`} aria-label={`${c.name}: ${t("nav.group.moves")}`} className={faceButton}>{t("nav.group.moves")}</Link>
                <Link href={`/transfer?to=card:${c.id}`} className={faceButton}>{t("cards.payDebt")}</Link>
                <Link href={`?edit=${c.id}`} scroll={false} className={faceButton}>{t("common.edit")}</Link>
                <AccountMore kind="card" id={c.id} name={c.name} excluded={!!c.exclude_from_stats} />
              </span>
            </li>
            );
          })}
        </ul>
      ) : null}
      {stTab ? null : <ArchivedAccounts rows={archived.filter((a) => a.kind === "credit_card").map((a) => ({ id: a.id, name: a.name, badge: bankBadge(banks, a) }))} />}
      {!stTab && sirala && cards.length > 1 ? (
        <FormDrawer closeHref="/cards" label={t("accounts.reorder")}>
          <ReorderForm budgetId={budget.id} closeHref="/cards" items={cards.map((c) => ({ id: c.id, name: c.name, badge: bankBadge(banks, c) }))} />
        </FormDrawer>
      ) : null}
      {stTab && cards.length ? <MovementHint>{t("cards.movementHint")}</MovementHint> : null}
      {stTab && !statements.length ? <p className="text-sm text-muted">{t("common.nothingYet")}</p> : null}
      {stTab && statements.length ? (
        <section className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
          <h2 className="text-sm font-semibold">{t("cards.statements")}</h2>
          <ul className="flex flex-col divide-y divide-line">
            {statements.map((st) => (
              <li key={st.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-sm font-semibold">{st.card_name}</span>
                  <span className="text-xs text-muted">
                    {t("cards.statementLine", {
                      cut: f.shortDate(st.statement_date),
                      due: st.original_due_date !== st.due_date ? f.shiftNote(st.original_due_date, st.due_date) : f.shortDate(st.due_date),
                    })}
                    {st.paid > 0 && st.phase !== "paid" ? ` · ${t("cards.paidAmount", { amount: f.money(st.paid) })}` : ""}
                  </span>
                  <span className={`self-start rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                    st.phase === "paid" ? "bg-primary-soft text-primary-strong" : st.phase === "overdue" ? "bg-accent-soft text-accent-text" : "bg-surface-alt text-muted"}`}>
                    {t(statementPhaseKey[st.phase])}
                  </span>
                </span>
                <span className="text-end">
                  <span className="block text-sm font-semibold tabular-nums">{f.money(st.phase === "paid" ? st.total : st.remaining)}</span>
                  {st.phase !== "paid" ? (
                    <span className="block text-xs text-muted tabular-nums">
                      {st.paid >= st.min_payment ? t("cards.minMet") : t("cards.minAmount", { amount: f.money(st.min_payment) })}
                    </span>
                  ) : null}
                </span>
                <StatementActions s={st} today={today} accounts={accounts} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
