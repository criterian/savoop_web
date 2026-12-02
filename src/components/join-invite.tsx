"use client";

import {
  acceptInvite, inviteCodeFrom, isInviteCode, previewInvite, roleHints, roleLabels, sharingErrorMessage, type InvitePreview,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { chooseBudget } from "@/lib/budget-choice";
import { createClient } from "@/lib/supabase/client";

const stateText: Record<InvitePreview["state"], string> = {
  valid: "",
  member: "Bu bütçenin zaten üyesisin.",
  used: "Bu davet kullanılmış ya da iptal edilmiş. Yeni bir davet iste.",
  expired: "Bu davetin süresi dolmuş. Yeni bir davet iste.",
};

/** Davet kodu ya da bağlantısıyla katılma: önce bütçeyi ve davet edeni gösterir, onaylanınca katılır */
export function JoinInvite({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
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
      if (!p) setError("Bu kodla bir davet bulunamadı. Kodu kontrol et.");
      else setPreview(p);
    } catch (e) {
      setError(sharingErrorMessage(e));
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
        else setError("Bu kodla bir davet bulunamadı. Kodu kontrol et.");
      })
      .catch((e) => live && setError(sharingErrorMessage(e)));
    return () => { live = false; };
  }, [initialCode]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const id = await acceptInvite(createClient(), normalized);
      chooseBudget(id);
      router.replace("/");
      router.refresh();
    } catch (e) {
      setError(sharingErrorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); if (isInviteCode(normalized)) check(normalized); }} noValidate className="flex flex-col gap-3">
        <Field label="Davet kodu" name="invite-code" placeholder="ABCD-EFGH-JKLM" autoComplete="off" autoCapitalize="characters"
          value={code} hint="Kodu ya da paylaşılan bağlantının tamamını yapıştırabilirsin."
          onChange={(e) => { setCode(e.target.value); setPreview(null); }} />
        {preview ? null : <div><Button type="submit" busy={busy} disabled={!isInviteCode(normalized)}>Daveti kontrol et</Button></div>}
      </form>
      {error ? <Notice tone="error">{error}</Notice> : null}
      {preview ? (
        <div className={`flex flex-col gap-2 rounded-2xl border-2 bg-surface p-5 ${preview.state === "valid" ? "border-primary" : "border-line"}`}>
          <span className="text-xs text-muted">{preview.inviter} seni davet ediyor</span>
          <span className="font-display text-2xl font-bold">{preview.budget_name}</span>
          <span className="text-sm text-muted">Yetkin: <b className="text-ink">{roleLabels[preview.role]}</b> · {roleHints[preview.role]}</span>
          {preview.state === "valid" ? (
            <div className="pt-1"><Button type="button" busy={busy} onClick={join}>Bütçeye katıl</Button></div>
          ) : (
            <Notice tone="error">{stateText[preview.state]}</Notice>
          )}
        </div>
      ) : null}
    </div>
  );
}
