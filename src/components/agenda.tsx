import { upcomingTitle, type AgendaGroup, type AgendaItem, type AgendaKind, type I18n } from "@savoop/core";
import Link from "next/link";

import { itemBox } from "@/components/item-box";
import { MoreDetails } from "@/components/more-details";

/** Satıra tıklayınca ödemenin yapıldığı ya da düzenlendiği ekran */
const target: Record<AgendaKind, string> = {
  card_due: "/cards?g=ekstre", card_statement: "/cards?g=ekstre",
  fixed_expense: "/recurring?g=hareket", variable_expense: "/recurring?g=hareket", card_charge: "/recurring?g=hareket",
  income: "/income?g=hareket", debt_in: "/debts", debt_out: "/debts", planned: "/planned", deposit_due: "/wealth", overdraft_due: "/accounts",
};

const PAID_SHOWN = 3;

/** Özet: günü geçen, bugünkü ve yaklaşan ödemeler; 7 günden sonrası kapalı gelir */
export function Agenda({ groups, days, i18n }: { groups: AgendaGroup[]; days: number; i18n: I18n }) {
  const { t, f } = i18n;
  const label = { overdue: t("occurrence.phase.overdue"), today: t("common.today"), week: t("overview.agenda.week"), later: t("overview.agenda.later"), paid: t("overview.agenda.paid") };
  const empty = groups.every((g) => !g.items.length);
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold">{t("overview.upcoming", { count: days })}</h2>
      {empty ? <p className="text-sm text-muted">{t("overview.upcomingEmpty")}</p> : groups.map((g) => {
        // ödenenlerin son üçü açık durur
        const shown = g.key === "later" ? 0 : g.key === "paid" ? PAID_SHOWN : g.items.length;
        const list = (items: AgendaItem[]) => (
          <ul className="flex flex-col gap-2 pt-2.5">
            {items.map((i) => <Row key={i.key} item={i} late={g.key === "overdue"} i18n={i18n} />)}
          </ul>
        );
        return (
          <div key={g.key} className="flex flex-col">
            <h3 className={`flex items-baseline justify-between gap-3 border-b pb-1.5 text-xs font-semibold ${g.key === "overdue" ? "border-accent text-accent-text" : g.key === "paid" ? "border-success-line text-success" : "border-line text-muted"}`}>
              <span>{label[g.key]}</span>
              {g.out > 0 ? <span className="tabular-nums">{t("overview.agenda.out", { amount: f.money(g.out) })}</span> : null}
            </h3>
            {!g.items.length ? <p className="py-3 text-sm text-muted">{t("overview.agenda.todayEmpty")}</p>
              : shown ? list(g.items.slice(0, shown)) : null}
            {g.items.length > shown ? <MoreDetails more={t("overview.more", { count: g.items.length - shown })} less={t("common.close")}>{list(g.items.slice(shown))}</MoreDetails> : null}
          </div>
        );
      })}
    </section>
  );
}

function note(i: AgendaItem, { t, f }: I18n): string {
  if (i.kind === "card_statement") return t("overview.statementEstimate", { amount: f.money(i.amount ?? 0) });
  const parts = [
    i.kind === "card_charge" && !i.paid ? t("overview.agenda.onCard") : null,
    i.kind !== "card_due" ? i.account : null,
    i.left != null ? t("transfer.remainingAmount", { amount: f.money(i.left) }) : null,
    i.estimate && i.kind !== "card_charge" ? t("common.estimated") : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

function Row({ item: i, late, i18n }: { item: AgendaItem; late: boolean; i18n: I18n }) {
  const { t, f } = i18n;
  const sub = note(i, i18n);
  const title = i.kind === "income" || i.kind === "card_charge" ? i.title : upcomingTitle({ kind: i.kind, title: i.title }, t);
  return (
    <li>
      <Link href={target[i.kind]} className={`${itemBox(i.paid ? "paid" : late ? "late" : undefined)} items-center gap-3`}>
        <span className="grid h-9 w-14 shrink-0 place-items-center rounded-lg bg-surface text-xs font-semibold tabular-nums">{f.shortDate(i.date)}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold">{title}</span>
          {i.shiftedFrom ? (
            <span className="self-start rounded-md bg-accent-soft px-1.5 py-0.5 text-xs font-semibold text-accent-text">{f.shiftNote(i.shiftedFrom, i.date)}</span>
          ) : i.paid ? (
            <span className="text-xs text-muted"><b className="font-semibold text-success">✓ {t(i.left != null ? "overview.agenda.minPaid" : i.kind === "income" ? "occurrence.phase.received" : "occurrence.phase.paid")}</b>{sub ? ` · ${sub}` : ""}</span>
          ) : sub ? <span className="text-xs text-muted">{sub}</span> : null}
        </span>
        <span className={`text-sm font-semibold tabular-nums whitespace-nowrap ${i.paid ? "text-success" : i.flow === "in" ? "text-primary" : i.flow === "none" ? "text-muted" : ""}`}>
          {i.kind === "card_statement" || i.amount == null ? "—" : `${i.flow === "in" ? "+" : ""}${i.estimate ? "~" : ""}${f.money(i.amount)}`}
        </span>
        <span aria-hidden className="text-muted rtl:rotate-180">›</span>
      </Link>
    </li>
  );
}
