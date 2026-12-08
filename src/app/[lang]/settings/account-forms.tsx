"use client";

import {
  authErrorMessage, deleteConfirmed, deleteMyAccount, updateDisplayName,
  validateDisplayName, validateEmailChange, validatePasswordChange,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice, type FieldError } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

type Note = { text: string; tone: "info" | "error" } | null;

export function ProfileForm({ current }: { current: string | null }) {
  const router = useRouter();
  const { t } = useI18n();
  const [name, setName] = useState(current ?? "");
  const [msg, setMsg] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const error = validateDisplayName(name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (error) return;
    setBusy(true);
    setMsg(null);
    try {
      await updateDisplayName(createClient(), name);
      setMsg({ text: t("common.saved"), tone: "info" });
      router.refresh();
    } catch {
      setMsg({ text: t("common.saveFailed"), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field label={t("settings.profile.name")} name="profile-name" placeholder={t("settings.profile.namePlaceholder")} autoComplete="name" value={name} error={error}
        hint={t("settings.profile.nameHint")} onChange={(e) => setName(e.target.value)} />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div><Button type="submit" busy={busy} disabled={!!error || name.trim() === (current ?? "")}>{t("common.save")}</Button></div>
    </form>
  );
}

export function EmailForm({ current }: { current: string | null }) {
  const { t } = useI18n();
  const [value, setValue] = useState("");
  const [error, setError] = useState<FieldError>(null);
  const [msg, setMsg] = useState<Note>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const err = validateEmailChange(value, current);
    setError(err);
    if (err) return;
    setBusy(true);
    setMsg(null);
    const { error: authErr } = await createClient().auth.updateUser({ email: value.trim() });
    setBusy(false);
    if (authErr) setMsg({ text: t.msg(authErrorMessage(authErr.message)), tone: "error" });
    else setMsg({ text: t("settings.email.sent", { email: value.trim() }), tone: "info" });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field label={t("settings.email.new")} name="new-email" type="email" autoComplete="email" placeholder={t("settings.email.placeholder")}
        value={value} error={error} hint={t("settings.email.current", { email: current ?? "—" })} onChange={(e) => setValue(e.target.value)} />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div><Button type="submit" busy={busy} disabled={!value.trim()}>{t("settings.email.submit")}</Button></div>
    </form>
  );
}

export function PasswordForm() {
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: FieldError; confirm?: FieldError }>({});
  const [msg, setMsg] = useState<Note>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs = validatePasswordChange(password, confirm);
    setErrors(errs);
    if (errs.password || errs.confirm) return;
    setBusy(true);
    setMsg(null);
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) setMsg({ text: t.msg(authErrorMessage(error.message)), tone: "error" });
    else {
      setPassword("");
      setConfirm("");
      setMsg({ text: t("settings.password.updated"), tone: "info" });
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("auth.newPassword.label")} name="new-password" type="password" autoComplete="new-password" value={password} error={errors.password}
          hint={t("settings.password.hint")} onChange={(e) => setPassword(e.target.value)} />
        <Field label={t("auth.newPassword.confirm")} name="new-password-confirm" type="password" autoComplete="new-password" value={confirm}
          error={errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div><Button type="submit" busy={busy} disabled={!password || !confirm}>{t("settings.password.submit")}</Button></div>
    </form>
  );
}

export function SignOutEverywhere() {
  const router = useRouter();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <Button type="button" variant="ghost" busy={busy} onClick={async () => {
      if (!window.confirm(t("settings.security.signOutConfirm"))) return;
      setBusy(true);
      await createClient().auth.signOut({ scope: "global" });
      router.replace("/login");
      router.refresh();
    }}>
      {t("settings.security.signOutAll")}
    </Button>
  );
}

export function DeleteAccount({ email, budgetCount, isPro }: { email: string | null; budgetCount: number; isPro: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { t, f } = useI18n();
  const [typed, setTyped] = useState("");
  const [msg, setMsg] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const word = t("settings.delete.word");
  const ok = deleteConfirmed(typed, word, f.tag);

  async function remove(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    setMsg(null);
    try {
      const supabase = createClient();
      await deleteMyAccount(supabase);
      await supabase.auth.signOut({ scope: "local" });
      router.replace("/login");
      router.refresh();
    } catch {
      setBusy(false);
      setMsg({ text: t("settings.delete.failed"), tone: "error" });
    }
  }

  if (!open) {
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)}
          className="min-h-11 rounded-xl border border-accent px-4 text-sm font-semibold text-accent-text hover:bg-accent-soft">
          {t("settings.delete.open")}
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={remove} noValidate className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5 rounded-xl bg-accent-soft p-4 text-sm text-accent-text">
        <span className="font-semibold">{t("settings.delete.irreversible")}</span>
        <span>{t("settings.delete.warning", { email: email ?? "", budgets: budgetCount ? t("settings.profile.budgetCount", { count: budgetCount }) : t("settings.delete.budgets") })}</span>
        {isPro ? <span>{t("settings.delete.storeNote")}</span> : null}
      </div>
      <Field label={t("settings.delete.typeToConfirm", { word })} name="delete-confirm" autoComplete="off" value={typed}
        onChange={(e) => setTyped(e.target.value)} />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!ok || busy} aria-busy={busy || undefined}
          className="min-h-12 rounded-xl bg-accent px-5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50">
          {busy ? t("common.deleting") : t("settings.delete.submit")}
        </button>
        <button type="button" onClick={() => { setOpen(false); setTyped(""); }} className="text-sm font-semibold text-primary">{t("common.cancel")}</button>
      </div>
    </form>
  );
}
