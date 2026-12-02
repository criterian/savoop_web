"use client";

import {
  createInvite, initials, inviteExpiresLabel, inviteShareText, removeMember, revokeInvite, roleHints, roleLabels,
  setMemberRole, sharingErrorMessage, type BudgetInvite, type BudgetMember, type MemberRole, type MyBudget,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button, Notice } from "@/components/form";
import { chooseBudget } from "@/lib/budget-choice";
import { createClient } from "@/lib/supabase/client";

type Msg = { text: string; tone: "info" | "error" } | null;

const linkFor = (code: string) => `${window.location.origin}/join/${code}`;

/** Üyeler, roller, davetler ve ayrılma. Sahip yönetir; diğerleri listeyi görür. */
export function SharingPanel({ budgetId, budgetName, members, invites, myRole }: {
  budgetId: string; budgetName: string; members: BudgetMember[]; invites: BudgetInvite[]; myRole: MemberRole | null;
}) {
  const router = useRouter();
  const owner = myRole === "owner";
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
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
      setMsg({ text: sharingErrorMessage(e), tone: "error" });
    }
  }

  async function invite() {
    setBusy(true);
    setMsg(null);
    try {
      setFresh(await createInvite(createClient(), budgetId, role));
      router.refresh();
    } catch (e) {
      setMsg({ text: sharingErrorMessage(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function copy(inv: BudgetInvite, what: "link" | "text") {
    const text = what === "link" ? linkFor(inv.code) : inviteShareText(inv.code, budgetName, linkFor(inv.code));
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`${inv.id}-${what}`);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setMsg({ text: "Kopyalanamadı; kodu elle seçip kopyalayabilirsin.", tone: "error" });
    }
  }

  async function leave() {
    const me = members.find((m) => m.is_me);
    if (!me || !window.confirm(`"${budgetName}" bütçesinden ayrılınsın mı? Yeniden katılmak için yeni bir davet gerekir.`)) return;
    try {
      await removeMember(createClient(), budgetId, me.user_id);
      chooseBudget("");
      router.replace("/");
      router.refresh();
    } catch (e) {
      setMsg({ text: sharingErrorMessage(e), tone: "error" });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="border-b border-line px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted">Üyeler · {members.length}</div>
        <ul className="divide-y divide-line">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${m.is_me ? "bg-primary text-on-primary" : "bg-primary-soft text-primary-strong"}`}>
                {initials(m.name, m.email)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-semibold">{m.name}{m.is_me ? " (sen)" : ""}</span>
                <span className="truncate text-xs text-muted">{m.email}</span>
              </span>
              {owner && !m.is_me ? (
                <span className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`role-${m.user_id}`}>{m.name} yetkisi</label>
                  <select id={`role-${m.user_id}`} value={m.role}
                    onChange={(e) => run(() => setMemberRole(createClient(), budgetId, m.user_id, e.target.value as MemberRole), `${m.name} artık: ${roleLabels[e.target.value as MemberRole].toLowerCase()}.`)}
                    className="min-h-9 rounded-lg border border-line bg-background px-2 text-sm">
                    {(["owner", "editor", "viewer"] as MemberRole[]).map((r) => <option key={r} value={r}>{roleLabels[r]}</option>)}
                  </select>
                  <button type="button" className="min-h-9 rounded-lg px-2 text-xs font-semibold text-accent-text hover:bg-accent-soft"
                    onClick={() => window.confirm(`${m.name} bu bütçeden çıkarılsın mı? Girdiği kayıtlar bütçede kalır.`)
                      && run(() => removeMember(createClient(), budgetId, m.user_id), `${m.name} çıkarıldı.`)}>
                    Çıkar
                  </button>
                </span>
              ) : (
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${m.role === "owner" ? "bg-accent-soft text-accent-text" : "bg-surface-alt text-muted"}`}>
                  {roleLabels[m.role]}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {owner ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
          <h3 className="text-sm font-semibold">Birini davet et</h3>
          <div role="radiogroup" aria-label="Yetkisi" className="flex flex-wrap gap-2">
            {(["editor", "viewer"] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={role === r} onClick={() => setRole(r)}
                className={`min-h-10 rounded-full border px-4 text-sm font-semibold ${role === r ? "border-primary bg-primary-soft text-primary-strong" : "border-line hover:bg-surface-alt"}`}>
                {roleLabels[r]}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">{roleHints[role]}. Kod 7 gün geçerli ve tek kullanımlık.</p>
          <div><Button type="button" busy={busy} onClick={invite}>Davet oluştur</Button></div>
          {fresh ? (
            <div className="flex flex-col gap-2 rounded-xl bg-primary-soft p-4 text-primary-strong">
              <span className="text-xs">Bu kodu ya da bağlantıyı davet edeceğin kişiye gönder:</span>
              <span className="select-all font-display text-2xl font-bold tracking-widest">{fresh.code}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => copy(fresh, "link")} className="min-h-9 rounded-lg bg-surface px-3 text-xs font-semibold text-ink hover:bg-background">
                  {copied === `${fresh.id}-link` ? "Kopyalandı ✓" : "Bağlantıyı kopyala"}
                </button>
                <button type="button" onClick={() => copy(fresh, "text")} className="min-h-9 rounded-lg bg-surface px-3 text-xs font-semibold text-ink hover:bg-background">
                  {copied === `${fresh.id}-text` ? "Kopyalandı ✓" : "Davet mesajını kopyala"}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
          Yetkin: <b className="text-ink">{myRole ? roleLabels[myRole] : "—"}</b>. Üye eklemek ya da rolleri değiştirmek için bütçe sahibine yaz.
        </p>
      )}

      {owner && invites.length ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="border-b border-line px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted">Bekleyen davetler</div>
          <ul className="divide-y divide-line">
            {invites.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="select-all font-semibold tracking-wider">{inv.code}</span>
                  <span className="text-xs text-muted">{roleLabels[inv.role]} · {inviteExpiresLabel(inv.expires_at)}</span>
                </span>
                <button type="button" onClick={() => copy(inv, "link")} className="min-h-9 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-primary-soft">
                  {copied === `${inv.id}-link` ? "Kopyalandı ✓" : "Bağlantıyı kopyala"}
                </button>
                <button type="button" onClick={() => run(() => revokeInvite(createClient(), inv.id), "Davet iptal edildi.")}
                  className="min-h-9 rounded-lg px-2 text-xs font-semibold text-accent-text hover:bg-accent-soft">
                  İptal et
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {myRole && (myRole !== "owner" || owners > 1) ? (
        <div><button type="button" onClick={leave} className="text-sm font-semibold text-accent-text hover:underline">Bu bütçeden ayrıl</button></div>
      ) : null}
    </div>
  );
}

/** Üyesi olunan bütçeler arasında geçiş */
export function BudgetSwitcher({ budgets, currentId }: { budgets: MyBudget[]; currentId: string }) {
  const router = useRouter();
  return (
    <div role="radiogroup" aria-label="Bütçe" className="grid gap-2 sm:grid-cols-2">
      {budgets.map((b) => {
        const on = b.id === currentId;
        return (
          <button key={b.id} type="button" role="radio" aria-checked={on}
            onClick={() => { if (!on) { chooseBudget(b.id); router.refresh(); } }}
            className={`flex flex-col items-start gap-0.5 rounded-xl border p-4 text-left ${on ? "border-2 border-primary bg-surface" : "border-line bg-surface hover:border-primary"}`}>
            <span className="flex w-full items-center justify-between gap-2">
              <span className={`text-sm font-semibold ${on ? "text-primary" : ""}`}>{b.name}</span>
              {on ? <span className="text-xs font-semibold text-primary">Açık ✓</span> : null}
            </span>
            <span className="text-xs text-muted">{roleLabels[b.role]} · {b.member_count > 1 ? `${b.member_count} kişi` : "yalnızca sen"}</span>
          </button>
        );
      })}
    </div>
  );
}
