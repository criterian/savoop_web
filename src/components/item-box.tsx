import type { BankBadge as Badge } from "@savoop/core";
import Link from "next/link";
import type { ReactNode } from "react";

import { BankBadge } from "@/components/bank-badge";

/** Özet kalemlerinin kutusu; late: günü geçmiş, paid: ödenmiş kalem */
export const itemBox = (tone?: "late" | "paid") =>
  `flex rounded-xl border p-3 transition-colors hover:border-primary ${tone === "late" ? "border-accent bg-accent-soft" : tone === "paid" ? "border-success-line bg-success-soft" : "border-line bg-background"}`;

/** Hesap, kart, taksit ve kredi kutusu: üstte ad ve ana tutar, altta etiketli ayrıntılar ve ilerleme */
export function ItemBox({ href, badge, name, sub, amount, note, negative, fields = [], progress }: {
  href: string; badge: Badge; name: string; sub?: string; amount: string; note?: string; negative?: boolean;
  fields?: { label: string; value: ReactNode }[]; progress?: number;
}) {
  return (
    <li>
      <Link href={href} className={`${itemBox()} flex-col gap-2.5`}>
        <span className="flex items-center gap-3">
          <BankBadge badge={badge} size={32} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="line-clamp-2 text-sm font-semibold">{name}</span>
            {sub ? <span className="text-xs text-muted">{sub}</span> : null}
          </span>
          <span className="flex flex-col items-end">
            <span className={`text-base font-semibold tabular-nums whitespace-nowrap ${negative ? "text-accent-text" : ""}`}>{amount}</span>
            {note ? <span className="text-xs text-accent-text">{note}</span> : null}
          </span>
        </span>
        {progress != null ? (
          <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-line">
            <span className="block h-1.5 rounded-full bg-primary" style={{ width: `${progress * 100}%` }} />
          </span>
        ) : null}
        {fields.length ? (
          <span className="grid grid-cols-2 gap-3 border-t border-line pt-2.5">
            {fields.map((x, i) => (
              <span key={x.label} className={`flex min-w-0 flex-col ${i % 2 ? "items-end text-end" : ""}`}>
                <span className="text-xs text-muted">{x.label}</span>
                <span className="text-sm font-semibold tabular-nums">{x.value}</span>
              </span>
            ))}
          </span>
        ) : null}
      </Link>
    </li>
  );
}
