import { bankBadge, type Bank, type CardFloat, type I18n } from "@savoop/core";

import { BankBadge } from "@/components/bank-badge";

/** Bugün harcanırsa son ödemesi en geç olan kart ve sonraki iki seçenek */
export function BestCard({ floats, banks, i18n }: { floats: CardFloat[]; banks: Bank[]; i18n: I18n }) {
  const { t, f } = i18n;
  const [best, ...rest] = floats;
  if (!best) return null;
  const days = (n: number) => t("cards.best.days", { count: n });
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">{t("cards.best.title")}</h2>
        <div className="flex items-center gap-3">
          <BankBadge badge={bankBadge(banks, best.card)} size={44} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-display text-xl font-semibold">{best.card.name}</span>
            {best.card.last4 ? <span className="text-xs text-muted">•••• {best.card.last4}</span> : null}
          </span>
          <span className="rounded-full bg-primary-soft px-3 py-1.5 text-sm font-semibold tabular-nums whitespace-nowrap text-primary-strong">{days(best.days)}</span>
        </div>
        <p className="text-sm">{t("cards.best.due", { date: f.shortDate(best.dueDate), cut: f.shortDate(best.statementDate) })}</p>
        {best.remaining != null ? <p className="text-xs text-muted">{t("cards.limit")} · {t("cards.limitRemaining", { amount: f.money(best.remaining) })}</p> : null}
      </div>
      {rest.length ? (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <h3 className="text-xs text-muted">{t("cards.best.others")}</h3>
          <ul className="flex flex-col gap-2">
            {rest.slice(0, 2).map((x) => (
              <li key={x.card.id} className="flex items-center gap-3 rounded-xl border border-line bg-background p-3 text-sm">
                <BankBadge badge={bankBadge(banks, x.card)} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{x.card.name}</span>
                  <span className="block text-xs text-muted">{f.shortDate(x.dueDate)}</span>
                </span>
                <span className="font-semibold tabular-nums whitespace-nowrap">{days(x.days)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
