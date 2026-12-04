"use client";

import { createBudget } from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

export function OnboardingForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  // Yanlış hesapla girildiyse (ör. Apple'da e-posta gizlendiyse) bütçe kurmadan yalnızca bu tarayıcıdan çıkılır
  async function switchAccount() {
    await createClient().auth.signOut({ scope: "local" });
    router.replace("/login");
    router.refresh();
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const day = Number(form.get("day"));
    if (!name || !Number.isInteger(day) || day < 1 || day > 31) return setError("Bütçe adı ve 1–31 arası bir devir günü gir.");
    setBusy(true);
    setError(null);
    try {
      await createBudget(createClient(), name, day);
      router.replace("/");
      router.refresh();
    } catch {
      setError("Bütçe oluşturulamadı. Bağlantını kontrol edip tekrar dene.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full max-w-md flex-col gap-4 rounded-3xl border border-line bg-surface p-6">
      <span className="text-sm text-muted">Başlarken</span>
      <h1 className="font-display text-2xl font-semibold">Bütçeni oluştur</h1>
      <p className="text-sm text-muted">Savoop ayını maaşının yattığı günden başlatır. Böylece dönem sonunda ne kalacağını doğru hesaplar.</p>
      {error && <Notice tone="error">{error}</Notice>}
      <Field label="Bütçe adı" name="name" defaultValue="Bütçem" required />
      <Field
        label="Ay devir günü"
        name="day"
        type="number"
        inputMode="numeric"
        min={1}
        max={31}
        defaultValue={1}
        required
        hint="Maaşın ayın 15'inde yatıyorsa 15 yaz. Sonradan Ayarlar'dan değiştirebilirsin."
      />
      <Button type="submit" busy={busy}>Bütçeyi oluştur</Button>
      <Link href="/join" className="self-center text-sm font-semibold text-primary hover:underline">Davet kodum var, ortak bütçeye katıl</Link>
      <div className="flex flex-col items-center gap-0.5 text-center text-xs text-muted">
        {email ? <span>{email} olarak giriş yaptın</span> : null}
        <button type="button" onClick={switchAccount} className="text-sm font-semibold text-muted hover:underline">Farklı hesapla giriş yap</button>
      </div>
    </form>
  );
}
