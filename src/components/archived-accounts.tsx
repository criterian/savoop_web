"use client";

import { entryErrorMessage, setAccountArchived, setDebtArchived, type BankBadge as Badge } from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { BankBadge } from "@/components/bank-badge";
import { useI18n } from "@/i18n/client";
import { createClient } from "@/lib/supabase/client";

/** Listenin altında kapalı duran arşiv: hareketlere git (hesap ve kart) ya da arşivden çıkar */
export function ArchivedAccounts({ rows, debts }: { rows: { id: string; name: string; badge?: Badge; note?: string }[]; debts?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  if (!rows.length) return null;

  async function restore(id: string) {
    setBusy(id);
    try {
      await (debts ? setDebtArchived : setAccountArchived)(createClient(), id, false);
      router.refresh();
    } catch (e) {
      window.alert(t.msg(entryErrorMessage(e)));
    } finally {
      setBusy(null);
    }
  }

  const action = "min-h-9 rounded-lg px-2 text-xs font-semibold leading-9 text-primary underline-offset-2 hover:underline disabled:opacity-60";
  return (
    <details className="rounded-2xl border border-line bg-surface p-5">
      <summary className="cursor-pointer text-sm font-semibold">{t("accounts.archived")} ({rows.length})</summary>
      <ul className="flex flex-col divide-y divide-line pt-2">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
            {a.badge ? <BankBadge badge={a.badge} size={28} /> : null}
            <span className="flex min-w-0 flex-1 flex-col text-sm font-semibold">
              {a.name}
              {a.note ? <span className="text-xs font-normal text-muted tabular-nums">{a.note}</span> : null}
            </span>
            {debts ? null : <Link href={`/transactions?donem=all&hesap=${a.id}`} aria-label={`${a.name}: ${t("nav.group.moves")}`} className={action}>{t("nav.group.moves")}</Link>}
            <button type="button" disabled={busy === a.id} onClick={() => restore(a.id)} className={action}>{t("accounts.unarchive")}</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
