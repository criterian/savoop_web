"use client";

import {
  authErrorMessage, deleteConfirmed, deleteMyAccount, DELETE_CONFIRM_WORD, updateDisplayName,
  validateDisplayName, validateEmailChange, validatePasswordChange,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

type Msg = { text: string; tone: "info" | "error" } | null;

export function ProfileForm({ current }: { current: string | null }) {
  const router = useRouter();
  const [name, setName] = useState(current ?? "");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const error = validateDisplayName(name);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (error) return;
    setBusy(true);
    setMsg(null);
    try {
      await updateDisplayName(createClient(), name);
      setMsg({ text: "Kaydedildi.", tone: "info" });
      router.refresh();
    } catch {
      setMsg({ text: "Kaydedilemedi. Tekrar dene.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field label="Adın" name="profile-name" placeholder="ör. Deniz Yılmaz" autoComplete="name" value={name} error={error}
        hint="Avatarında ve paylaştığın bütçelerde görünür." onChange={(e) => setName(e.target.value)} />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div><Button type="submit" busy={busy} disabled={!!error || name.trim() === (current ?? "")}>Kaydet</Button></div>
    </form>
  );
}

export function EmailForm({ current }: { current: string | null }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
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
    if (authErr) setMsg({ text: authErrorMessage(authErr.message), tone: "error" });
    else setMsg({ text: `Onay bağlantısı ${value.trim()} adresine gönderildi. Bağlantıya tıklayınca e-postan değişir.`, tone: "info" });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Field label="Yeni e-posta" name="new-email" type="email" autoComplete="email" placeholder="ornek@mail.com"
        value={value} error={error} hint={`Şu anki adresin: ${current ?? "—"}`} onChange={(e) => setValue(e.target.value)} />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div><Button type="submit" busy={busy} disabled={!value.trim()}>Onay bağlantısı gönder</Button></div>
    </form>
  );
}

export function PasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [msg, setMsg] = useState<Msg>(null);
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
    if (error) setMsg({ text: authErrorMessage(error.message), tone: "error" });
    else {
      setPassword("");
      setConfirm("");
      setMsg({ text: "Şifren güncellendi.", tone: "info" });
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Yeni şifre" name="new-password" type="password" autoComplete="new-password" value={password} error={errors.password}
          hint="En az 8 karakter; harf ve rakam içersin." onChange={(e) => setPassword(e.target.value)} />
        <Field label="Yeni şifre (tekrar)" name="new-password-confirm" type="password" autoComplete="new-password" value={confirm}
          error={errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div><Button type="submit" busy={busy} disabled={!password || !confirm}>Şifreyi değiştir</Button></div>
    </form>
  );
}

export function SignOutEverywhere() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button type="button" variant="ghost" busy={busy} onClick={async () => {
      if (!window.confirm("Bu tarayıcı dahil, hesabının açık olduğu her yerde oturum kapansın mı?")) return;
      setBusy(true);
      await createClient().auth.signOut({ scope: "global" });
      router.replace("/login");
      router.refresh();
    }}>
      Tüm cihazlardan çıkış yap
    </Button>
  );
}

export function DeleteAccount({ email, budgetCount, isPro }: { email: string | null; budgetCount: number; isPro: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const ok = deleteConfirmed(typed);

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
      setMsg({ text: "Hesap silinemedi. Bağlantını kontrol edip tekrar dene.", tone: "error" });
    }
  }

  if (!open) {
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)}
          className="min-h-11 rounded-xl border border-accent px-4 text-sm font-semibold text-accent-text hover:bg-accent-soft">
          Hesabımı sil…
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={remove} noValidate className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5 rounded-xl bg-accent-soft p-4 text-sm text-accent-text">
        <span className="font-semibold">Bu işlem geri alınamaz</span>
        <span>
          {email} hesabı ve yalnızca sana ait {budgetCount ? `${budgetCount} bütçe` : "bütçeler"}; içindeki hesaplar, kartlar, krediler,
          harcamalar ve hatırlatmalarla birlikte kalıcı olarak silinir. Başka biriyle ortak sahip olduğun bütçeler onda kalır.
        </span>
        {isPro ? <span>Mağaza aboneliğin otomatik iptal edilmez; önce mağaza ayarlarından iptal et.</span> : null}
      </div>
      <Field label={`Onaylamak için ${DELETE_CONFIRM_WORD} yaz`} name="delete-confirm" autoComplete="off" value={typed}
        onChange={(e) => setTyped(e.target.value)} />
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!ok || busy} aria-busy={busy || undefined}
          className="min-h-12 rounded-xl bg-accent px-5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50">
          {busy ? "Siliniyor…" : "Hesabımı kalıcı olarak sil"}
        </button>
        <button type="button" onClick={() => { setOpen(false); setTyped(""); }} className="text-sm font-semibold text-primary">Vazgeç</button>
      </div>
    </form>
  );
}
