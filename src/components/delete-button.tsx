"use client";

import { deleteCard, deleteInstallmentPlan, deleteRecurring, deleteTransaction, entryErrorMessage } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

const warning = {
  card: "deleteButton.warning.card",
  recurring: "deleteButton.warning.recurring",
  installment: "deleteButton.warning.installment",
  transaction: "deleteButton.warning.transaction",
} as const;
type Kind = keyof typeof warning;
const remover = { card: deleteCard, recurring: deleteRecurring, installment: deleteInstallmentPlan, transaction: deleteTransaction };

/** Onay sorup kartı ya da düzenli kalemi siler */
export function DeleteButton({ kind, id, name, tone = "light" }: { kind: Kind; id: string; name: string; tone?: "light" | "muted" }) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm(`${t("deleteButton.confirm", { name })}\n\n${t(warning[kind])}`)) return;
    setBusy(true);
    try {
      const db = createClient();
      await remover[kind](db, id);
      router.refresh();
    } catch (e) {
      window.alert(t.msg(entryErrorMessage(e)));
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={remove}
      disabled={busy}
      aria-label={t("deleteButton.aria", { name })}
      className={`min-h-9 self-start rounded-lg px-2 text-xs font-semibold underline-offset-2 hover:underline disabled:opacity-60 ${tone === "light" ? "text-white/85" : "text-muted"}`}
    >
      {busy ? t("common.deleting") : t("common.delete")}
    </button>
  );
}
