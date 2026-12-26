"use client";

import { deleteAccount, deleteCard, deleteDebt, entryErrorMessage, setAccountArchived, setAccountExcluded, setDebtArchived, setDebtExcluded } from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MenuDetails } from "@/components/menu-details";
import { useI18n } from "@/i18n/client";
import { createClient } from "@/lib/supabase/client";

const actions = {
  account: { exclude: setAccountExcluded, archive: setAccountArchived, remove: deleteAccount, stats: "accounts.statsNote", archiveNote: "accounts.archiveNote", confirm: "deleteButton.confirm", warning: "accounts.deleteWarning" },
  card: { exclude: setAccountExcluded, archive: setAccountArchived, remove: deleteCard, stats: "accounts.statsNote", archiveNote: "accounts.archiveNote", confirm: "deleteButton.confirm", warning: "deleteButton.warning.card" },
  debt: { exclude: setDebtExcluded, archive: setDebtArchived, remove: deleteDebt, stats: "debts.statsNote", archiveNote: "debts.archiveNote", confirm: "debts.deleteConfirm", warning: "debts.deleteWarning" },
  party: { exclude: setAccountExcluded, archive: setAccountArchived, remove: deleteAccount, stats: "parties.statsNote", archiveNote: "parties.archiveNote", confirm: "deleteButton.confirm", warning: "parties.deleteWarning" },
} as const;

/** Hesap, kart, cari ve borç/alacak kaydının ⋯ menüsü: istatistik dışı tut, arşive taşı, sil */
export function AccountMore({ id, name, excluded, kind = "account" }: { id: string; name: string; excluded: boolean; kind?: keyof typeof actions }) {
  const a = actions[kind];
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
      <summary aria-label={`${name}: ${t("accounts.more")}`} className={`grid size-9 cursor-pointer list-none place-items-center rounded-lg [&::-webkit-details-marker]:hidden ${kind === "debt" ? "text-muted hover:bg-surface-alt" : "bg-white/15 hover:bg-white/25"}`}>
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      </summary>
      <div className={`absolute end-0 z-20 flex w-72 max-w-[80vw] flex-col rounded-xl border border-line bg-surface p-1.5 text-ink shadow-xl ${kind === "debt" ? "top-full mt-1" : "bottom-full mb-2"}`}>
        <button type="button" disabled={busy} className={item} onClick={() => run((db) => a.exclude(db, id, !excluded))}>
          {t(excluded ? "accounts.statsInclude" : "accounts.statsExclude")}
          {excluded ? null : <span className="text-xs font-normal text-muted">{t(a.stats)}</span>}
        </button>
        <button type="button" disabled={busy} className={item}
          onClick={() => run((db) => a.archive(db, id, true), `${t("accounts.archiveConfirm", { name })}\n\n${t(a.archiveNote)}`)}>
          {t("accounts.archive")}
        </button>
        <button type="button" disabled={busy} className={`${item} text-accent-text`}
          onClick={() => run((db) => a.remove(db, id), `${t(a.confirm, { name })}\n\n${t(a.warning)}`)}>
          {t("common.delete")}
        </button>
      </div>
    </MenuDetails>
  );
}
