"use client";

import {
  acceptInvite, inviteCodeFrom, isInviteCode, previewInvite, roleHintKey, roleLabelKey, sharingErrorMessage, type InvitePreview, type MessageKey,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { chooseBudget } from "@/lib/budget-choice";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

const stateText: Record<Exclude<InvitePreview["state"], "valid">, MessageKey> = {
  member: "join.state.member",
  used: "join.state.used",
  expired: "join.state.expired",
};

/** Davet kodu ya da bağlantısıyla katılma: önce bütçeyi ve davet edeni gösterir, onaylanınca katılır */
export function JoinInvite({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const { t } = useI18n();
  const [code, setCode] = useState(initialCode);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const normalized = inviteCodeFrom(code);

  async function check(c: string) {
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const p = await previewInvite(createClient(), c);
      if (!p) setError(t("join.notFound"));
      else setPreview(p);
    } catch (e) {
      setError(t.msg(sharingErrorMessage(e)));
    } finally {
      setBusy(false);
    }
  }

  // Bağlantıyla gelindiyse kod hazır: hemen kontrol et
  useEffect(() => {
    if (!isInviteCode(initialCode)) return;
    let live = true;
    previewInvite(createClient(), initialCode)
      .then((p) => {
        if (!live) return;
        if (p) setPreview(p);
        else setError(t("join.notFound"));
      })
      .catch((e) => live && setError(t.msg(sharingErrorMessage(e))));
    return () => { live = false; };
  }, [initialCode, t]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const id = await acceptInvite(createClient(), normalized);
      chooseBudget(id);
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError(t.msg(sharingErrorMessage(e)));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (isInviteCode(normalized)) check(normalized); }} noValidate className="flex flex-col gap-3">
        <Field label={t("join.codeLabel")} name="invite-code" placeholder="ABCD-EFGH-JKLM" autoComplete="off" autoCapitalize="characters"
          value={code} hint={t("join.codeHint")}
          onChange={(e) => { setCode(e.target.value); setPreview(null); }} />
        {preview ? null : <div><Button type="submit" busy={busy} disabled={!isInviteCode(normalized)}>{t("join.check")}</Button></div>}
      </form>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {preview ? (
        <div className={`flex flex-col gap-2 rounded-2xl border-2 bg-surface p-5 ${preview.state === "valid" ? "border-primary" : "border-line"}`}>
          <span className="text-xs text-muted">{t("join.invitedBy", { name: preview.inviter })}</span>
          <span className="font-display text-2xl font-bold">{preview.budget_name}</span>
          <span className="text-sm text-muted">{t.rich("join.yourRole", { role: <b key="r" className="text-ink">{t(roleLabelKey[preview.role])}</b> })} · {t(roleHintKey[preview.role])}</span>
          {preview.state === "valid" ? (
            <div className="pt-1"><Button type="button" busy={busy} onClick={join}>{t("join.join")}</Button></div>
          ) : (
            <Notice tone="error">{t(stateText[preview.state as keyof typeof stateText])}</Notice>
          )}
        </div>
      ) : null}
    </div>
  );
}
