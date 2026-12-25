"use client";

import { entryErrorMessage, removeListedTransaction, removeWarningKey, transactionTitle, type TransactionListRow } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

/** Onay sorup satırı türüne göre siler; düzenli kayıtta ödendi / geldi işaretini geri alır */
export function RemoveButton({ row }: { row: TransactionListRow }) {
  const { t, f } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const title = transactionTitle(row, t);
  const undo = !!row.recurring_kind;

  async function remove() {
    const text = [
      undo ? `${title}: ${t("common.undo")}` : t("deleteButton.confirm", { name: title }),
      `${f.shortDate(row.occurred_on)} · ${f.money(row.amount, row.currency)}`,
      row.counter_account ? `${row.account} → ${row.counter_account}` : row.account,
      `\n${t(removeWarningKey(row))}`,
    ].filter(Boolean).join("\n");
    if (!window.confirm(text)) return;
    setBusy(true);
    try {
      await removeListedTransaction(createClient(), row);
      router.refresh();
    } catch (e) {
      window.alert(t.msg(entryErrorMessage(e)));
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={remove} disabled={busy} aria-label={undo ? `${title}: ${t("common.undo")}` : t("deleteButton.aria", { name: title })}
      className="min-h-9 rounded-lg px-2 text-xs font-semibold text-muted underline-offset-2 hover:underline disabled:opacity-60">
      {undo ? t("common.undo") : busy ? t("common.deleting") : t("common.delete")}
    </button>
  );
}
