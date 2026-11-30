"use client";

import { deleteCard, deleteRecurring, entryErrorMessage } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { createClient } from "@/lib/supabase/client";

const warning = {
  card: "Karta bağlı ekstreler, taksitler ve harcamalar da silinir. Bu işlem geri alınamaz.",
  recurring: "Planlanan tüm tekrarları da silinir.",
};

/** Onay sorup kartı ya da düzenli kalemi siler */
export function DeleteButton({ kind, id, name, tone = "light" }: { kind: "card" | "recurring"; id: string; name: string; tone?: "light" | "muted" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm(`${name} silinsin mi?\n\n${warning[kind]}`)) return;
    setBusy(true);
    try {
      const db = createClient();
      await (kind === "card" ? deleteCard(db, id) : deleteRecurring(db, id));
      router.refresh();
    } catch (e) {
      window.alert(entryErrorMessage(e));
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={remove}
      disabled={busy}
      aria-label={`${name} sil`}
      className={`min-h-9 self-start rounded-lg px-2 text-xs font-semibold underline-offset-2 hover:underline disabled:opacity-60 ${tone === "light" ? "text-white/85" : "text-muted"}`}
    >
      {busy ? "Siliniyor…" : "Sil"}
    </button>
  );
}
