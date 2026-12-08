"use client";

import {
  createInvite, initials, inviteExpiresLabel, inviteShareText, removeMember, revokeInvite, roleHintKey, roleLabelKey,
  setMemberRole, sharingErrorMessage, type BudgetInvite, type BudgetMember, type MemberRole, type MyBudget,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Notice } from "@/components/form";
import { chooseBudget } from "@/lib/budget-choice";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

type Note = { text: string; tone: "info" | "error" } | null;

const linkFor = (code: string) => `${window.location.origin}/join/${code}`;

/** Üyeler, roller, davetler ve ayrılma. Sahip yönetir; diğerleri listeyi görür. */
export function SharingPanel({ budgetId, budgetName, members, invites, myRole }: {
  budgetId: string; budgetName: string; members: BudgetMember[]; invites: BudgetInvite[]; myRole: MemberRole | null;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const owner = myRole === "owner";
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Note>(null);
  const [fresh, setFresh] = useState<BudgetInvite | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const owners = members.filter((m) => m.role === "owner").length;

  async function run(fn: () => Promise<unknown>, done?: string) {
    setMsg(null);
    try {
      await fn();
      if (done) setMsg({ text: done, tone: "info" });
      router.refresh();
    } catch (e) {
      setMsg({ text: t.msg(sharingErrorMessage(e)), tone: "error" });
    }
  }

  async function invite() {
    setBusy(true);
    setMsg(null);
    try {
      setFresh(await createInvite(createClient(), budgetId, role));
      router.refresh();
    } catch (e) {
      setMsg({ text: t.msg(sharingErrorMessage(e)), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function copy(inv: BudgetInvite, what: "link" | "text") {
    const text = what === "link" ? linkFor(inv.code) : inviteShareText(t, inv.code, budgetName, linkFor(inv.code));
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${inv.id}-${what}`);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setMsg({ text: t("sharing.copyFailed"), tone: "error" });
    }
  }

  async function leave() {
    const me = members.find((m) => m.is_me);
    if (!me || !window.confirm(t("sharing.leaveConfirm", { budget: budgetName }))) return;
    try {
      await removeMember(createClient(), budgetId, me.user_id);
      chooseBudget("");
      router.replace("/");
      router.refresh();
    } catch (e) {
      setMsg({ text: t.msg(sharingErrorMessage(e)), tone: "error" });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted">{t("sharing.members", { count: members.length })}</div>
        <ul className="divide-y divide-line">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${m.is_me ? "bg-primary text-on-primary" : "bg-primary-soft text-primary-strong"}`}>
                {initials(m.name, m.email)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold">{m.is_me ? t("sharing.you", { name: m.name }) : m.name}</span>
                <span className="truncate text-xs text-muted">{m.email}</span>
              </span>
              {owner && !m.is_me ? (
                <span className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`role-${m.user_id}`}>{t("sharing.roleOf", { name: m.name })}</label>
                  <select id={`role-${m.user_id}`} value={m.role}
                    onChange={(e) => run(() => setMemberRole(createClient(), budgetId, m.user_id, e.target.value as MemberRole), t("sharing.roleChanged", { name: m.name, role: t(roleLabelKey[e.target.value as MemberRole]) }))}
                    className="min-h-9 rounded-lg border border-line bg-background px-2 text-sm">
                    {(["owner", "editor", "viewer"] as MemberRole[]).map((r) => <option key={r} value={r}>{t(roleLabelKey[r])}</option>)}
                  </select>
                  <button type="button" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-accent-text hover:bg-accent-soft"
                    onClick={() => window.confirm(t("sharing.removeConfirm", { name: m.name }))
                      && run(() => removeMember(createClient(), budgetId, m.user_id), t("sharing.removed", { name: m.name }))}>
                    {t("sharing.remove")}
                  </button>
                </span>
              ) : (
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${m.role === "owner" ? "bg-accent-soft text-accent-text" : "bg-surface-alt text-muted"}`}>
                  {t(roleLabelKey[m.role])}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {owner ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <h3 className="text-sm font-semibold">{t("sharing.inviteTitle")}</h3>
          <div role="radiogroup" aria-label={t("sharing.access")} className="flex flex-wrap gap-2">
            {(["editor", "viewer"] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={role === r} onClick={() => setRole(r)}
                className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${role === r ? "border-primary bg-primary-soft text-primary-strong" : "border-line hover:bg-surface-alt"}`}>
                {t(roleLabelKey[r])}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">{t(roleHintKey[role])}. {t("sharing.codeValidity")}</p>
          <div><Button type="button" busy={busy} onClick={invite}>{t("sharing.createInvite")}</Button></div>
          {fresh ? (
            <div className="flex flex-col gap-2 rounded-xl bg-primary-soft p-4 text-primary-strong">
              <span className="text-xs">{t("sharing.sendThis")}</span>
              <span className="select-all font-display text-2xl font-bold tracking-widest">{fresh.code}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => copy(fresh, "link")} className="min-h-9 rounded-lg bg-surface px-3 text-xs font-semibold text-ink hover:bg-background">
                  {copied === `${fresh.id}-link` ? t("sharing.copied") : t("sharing.copyLink")}
                </button>
                <button type="button" onClick={() => copy(fresh, "text")} className="min-h-9 rounded-lg bg-surface px-3 text-xs font-semibold text-ink hover:bg-background">
                  {copied === `${fresh.id}-text` ? t("sharing.copied") : t("sharing.copyMessage")}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
          {t.rich("sharing.yourAccess", { role: <b key="r" className="text-ink">{myRole ? t(roleLabelKey[myRole]) : "—"}</b> })}
        </p>
      )}

      {owner && invites.length ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="border-b border-line px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted">{t("sharing.pending")}</div>
          <ul className="divide-y divide-line">
            {invites.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="select-all font-semibold tracking-wider">{inv.code}</span>
                  <span className="text-xs text-muted">{t(roleLabelKey[inv.role])} · {t.msg(inviteExpiresLabel(inv.expires_at))}</span>
                </span>
                <button type="button" onClick={() => copy(inv, "link")} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-primary-soft">
                  {copied === `${inv.id}-link` ? t("sharing.copied") : t("sharing.copyLink")}
                </button>
                <button type="button" onClick={() => run(() => revokeInvite(createClient(), inv.id), t("sharing.revoked"))}
                  className="min-h-9 rounded-lg px-2 text-xs font-semibold text-accent-text hover:bg-accent-soft">
                  {t("sharing.revoke")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {myRole && (myRole !== "owner" || owners > 1) ? (
        <div><button type="button" onClick={leave} className="text-sm font-semibold text-accent-text hover:underline">{t("sharing.leave")}</button></div>
      ) : null}
    </div>
  );
}

/** Üyesi olunan bütçeler arasında geçiş */
export function BudgetSwitcher({ budgets, currentId }: { budgets: MyBudget[]; currentId: string }) {
  const router = useRouter();
  const { t } = useI18n();
  return (
    <div role="radiogroup" aria-label={t("settings.budget.title")} className="grid gap-2 sm:grid-cols-2">
      {budgets.map((b) => {
        const on = b.id === currentId;
        return (
          <button key={b.id} type="button" role="radio" aria-checked={on}
            onClick={() => { if (!on) { chooseBudget(b.id); router.refresh(); } }}
            className={`flex flex-col items-start gap-0.5 rounded-xl border p-4 text-start ${on ? "border-2 border-primary bg-surface" : "border-line bg-surface hover:border-primary"}`}>
            <span className="flex w-full items-center justify-between gap-2">
              <span className={`text-sm font-semibold ${on ? "text-primary" : ""}`}>{b.name}</span>
              {on ? <span className="text-xs font-semibold text-primary">{t("sharing.openCheck")}</span> : null}
            </span>
            <span className="text-xs text-muted">{t(roleLabelKey[b.role])} · {b.member_count > 1 ? t("sharing.people", { count: b.member_count }) : t("sharing.onlyYou")}</span>
          </button>
        );
      })}
    </div>
  );
}
