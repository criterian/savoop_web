import { cashFlowAlert, type CashAlert, type CashFlowRow } from "@savoop/core";

import { money, shortDate } from "@/lib/format";

export function alertText(a: CashAlert, limit: number): string | null {
  if (a.level === "ok" || !a.minDay) return null;
  const when = shortDate(a.firstNegativeDay ?? a.minDay);
  if (a.level === "over_limit") {
    return `${when} itibarıyla hesapların toplamı eksiye düşüyor; en düşük ${money(a.minBalance)} (${shortDate(a.minDay)}) KMH limitini (${money(limit)}) aşıyor.`;
  }
  return `${when} itibarıyla hesapların toplamı eksiye düşüyor (en düşük ${money(a.minBalance)}, ${shortDate(a.minDay)})${limit > 0 ? "; KMH kullanılacak" : ""}.`;
}

export function computeAlert(rows: CashFlowRow[], balance: number, limit: number) {
  const start = rows.length ? rows[0].balance - rows[0].amount : balance;
  return cashFlowAlert(rows, start, limit);
}

/** Özet: hesaplardaki toplam ve eksiye düşme uyarısı */
export function CashSummary({ rows, balance, limit, days }: { rows: CashFlowRow[]; balance: number; limit: number; days: number }) {
  const alert = computeAlert(rows, balance, limit);
  const text = alertText(alert, limit);
  return (
    <section className={`flex flex-col gap-2 rounded-2xl border bg-surface p-5 ${text ? "border-accent" : "border-line"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">Hesaplarında</h2>
        <a href="/accounts" className={`font-display text-xl font-semibold tabular-nums ${balance < 0 ? "text-accent-text" : ""}`}>{money(balance)}</a>
      </div>
      {text ? (
        <p role="alert" className="text-sm text-accent-text">{text}</p>
      ) : (
        <p className="text-sm text-muted">
          Önümüzdeki {days} günde planlı ödemelerle hesapların eksiye düşmüyor
          {alert.minDay ? `; en düşük ${money(alert.minBalance)} (${shortDate(alert.minDay)})` : ""}.
        </p>
      )}
    </section>
  );
}

/** Projeksiyon / Hesaplar: gün gün nakit akışı */
export function CashFlowTable({ rows, balance, limit, days }: { rows: CashFlowRow[]; balance: number; limit: number; days: number }) {
  const text = alertText(computeAlert(rows, balance, limit), limit);
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">Günlük nakit akışı · {days} gün</h2>
        <p className="text-xs text-muted">Nakit ve vadesiz hesapların toplamı; maaş, kira, faturalar ve kart son ödemeleriyle. Günlük harcama tahmini dahil değil.</p>
        {text ? <p role="alert" className="text-sm text-accent-text">{text}</p> : null}
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="py-1 font-medium">Gün</th>
            <th className="py-1 font-medium">Kalem</th>
            <th className="py-1 text-right font-medium">Tutar</th>
            <th className="py-1 text-right font-medium">Bakiye</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          <tr>
            <td className="py-2 text-muted">Bugün</td>
            <td className="py-2 text-muted">Güncel toplam</td>
            <td />
            <td className={`py-2 text-right font-semibold tabular-nums ${balance < 0 ? "text-accent-text" : ""}`}>{money(balance)}</td>
          </tr>
          {rows.map((r, i) => (
            <tr key={`${r.day}-${r.title}-${i}`}>
              <td className="py-2 whitespace-nowrap text-muted">{shortDate(r.day)}</td>
              <td className="py-2">{r.title}</td>
              <td className={`py-2 text-right tabular-nums ${r.amount > 0 ? "text-primary" : ""}`}>{r.amount > 0 ? "+" : "−"}{money(Math.abs(r.amount))}</td>
              <td className={`py-2 text-right font-semibold tabular-nums ${r.balance < 0 ? "text-accent-text" : ""}`}>{money(r.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length ? <p className="text-sm text-muted">Önümüzdeki günlerde planlı giriş ya da çıkış yok.</p> : null}
    </section>
  );
}
