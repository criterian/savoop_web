"use client";

import { deleteAccount, deleteCard, entryErrorMessage, setAccountArchived, setAccountExcluded } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MenuDetails } from "@/components/menu-details";
import { useI18n } from "@/i18n/client";
import { createClient } from "@/lib/supabase/client";

/** Kart yüzündeki ⋯ menüsü: istatistik dışı tut, arşive taşı, sil */
export function AccountMore({ id, name, excluded, card }: { id: string; name: string; excluded: boolean; card?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(action: (db: ReturnType<typeof createClient>) => Promise<void>, confirm?: string) {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    try {
      await action(createClient());
      router.refresh();
    } catch (e) {
      window.alert(t.msg(entryErrorMessage(e)));
    } finally {
      setBusy(false);
    }
  }

  const item = "flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-start text-sm font-semibold hover:bg-surface-alt disabled:opacity-60";
  return (
    <MenuDetails className="relative ms-auto">
      <summary aria-label={`${name}: ${t("accounts.more")}`} className="grid size-9 cursor-pointer list-none place-items-center rounded-lg bg-white/15 hover:bg-white/25 [&::-webkit-details-marker]:hidden">
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      </summary>
      <div className="absolute end-0 bottom-full z-20 mb-2 flex w-72 max-w-[80vw] flex-col rounded-xl border border-line bg-surface p-1.5 text-ink shadow-xl">
        <button type="button" disabled={busy} className={item} onClick={() => run((db) => setAccountExcluded(db, id, !excluded))}>
          {t(excluded ? "accounts.statsInclude" : "accounts.statsExclude")}
          {excluded ? null : <span className="text-xs font-normal text-muted">{t("accounts.statsNote")}</span>}
        </button>
        <button type="button" disabled={busy} className={item}
          onClick={() => run((db) => setAccountArchived(db, id, true), `${t("accounts.archiveConfirm", { name })}\n\n${t("accounts.archiveNote")}`)}>
          {t("accounts.archive")}
        </button>
        <button type="button" disabled={busy} className={`${item} text-accent-text`}
          onClick={() => run((db) => (card ? deleteCard : deleteAccount)(db, id), `${t("deleteButton.confirm", { name })}\n\n${t(card ? "deleteButton.warning.card" : "accounts.deleteWarning")}`)}>
          {t("common.delete")}
        </button>
      </div>
    </MenuDetails>
  );
}
