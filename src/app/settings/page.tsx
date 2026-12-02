import { fetchCountryMinRate, fetchInvites, fetchMembers, fetchMyBudgets, type BudgetInvite } from "@savoop/core";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { Avatar, PlanBadge } from "@/components/account-menu";
import { AppBar } from "@/components/app-bar";
import { Sidebar } from "@/components/sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { getAccount } from "@/lib/account";
import { requireBudget } from "@/lib/data";

import { DeleteAccount, EmailForm, PasswordForm, ProfileForm, SignOutEverywhere } from "./account-forms";
import { BudgetForm } from "./budget-form";
import { MembershipPanel } from "./membership-panel";
import { MinRateForm } from "./min-rate-form";
import { BudgetSwitcher, SharingPanel } from "./sharing-panel";

export const metadata: Metadata = { title: "Ayarlar · Savoop" };

const sections = [
  { id: "profil", label: "Profil" },
  { id: "uyelik", label: "Üyelik" },
  { id: "ortak", label: "Ortak bütçe" },
  { id: "guvenlik", label: "Giriş ve güvenlik" },
  { id: "butce", label: "Bütçe" },
  { id: "gorunum", label: "Görünüm" },
  { id: "hesap-sil", label: "Hesabı sil" },
];

export default function SettingsPage() {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active="/settings" />
      <main className="flex min-w-0 max-w-5xl flex-1 flex-col gap-5 px-4 pb-16 pt-2 md:px-8 md:pt-3">
        <AppBar title="Ayarlar" eyebrow="Hesap, üyelik ve bütçe tercihleri" />
        <div className="grid gap-8 lg:grid-cols-[11rem_1fr]">
          {/* Bölüm içi gezinme */}
          <nav aria-label="Ayarlar bölümleri" className="-mx-1 flex gap-1 overflow-x-auto lg:sticky lg:top-24 lg:mx-0 lg:flex-col lg:self-start">
            {sections.map((s) => (
              <a key={s.id} href={`#${s.id}`}
                className={`flex min-h-10 shrink-0 items-center rounded-lg px-3 text-sm hover:bg-surface-alt ${s.id === "hesap-sil" ? "text-accent-text" : "text-muted hover:text-ink"}`}>
                {s.label}
              </a>
            ))}
          </nav>
          <div className="flex min-w-0 flex-col gap-10">
            <Suspense fallback={<p className="text-sm text-muted">Yükleniyor…</p>}>
              <Settings />
            </Suspense>
          </div>
        </div>
      </main>
    </div>
  );
}

function Section({ id, title, description, children, danger }: { id: string; title: string; description: string; children: ReactNode; danger?: boolean }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-24 flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h2 id={`${id}-title`} className={`font-display text-lg font-semibold ${danger ? "text-accent-text" : ""}`}>{title}</h2>
        <p className="text-sm text-muted">{description}</p>
      </div>
      {children}
    </section>
  );
}

const card = "flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5";

async function Settings() {
  const [{ supabase, budget }, me] = await Promise.all([requireBudget(), getAccount()]);
  const [countryRate, members, budgets] = await Promise.all([
    fetchCountryMinRate(supabase, budget.country), fetchMembers(supabase, budget.id), fetchMyBudgets(supabase),
  ]);
  const myRole = budgets.find((b) => b.id === budget.id)?.role ?? null;
  const invites: BudgetInvite[] = myRole === "owner" ? await fetchInvites(supabase, budget.id) : [];
  const a = me.account;

  return (
    <>
      <Section id="profil" title="Profil" description="Adın avatarında ve paylaştığın bütçelerde görünür.">
        <div className={card}>
          <div className="flex items-center gap-4">
            <Avatar initials={me.initials} isPro={me.isPro} size="lg" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-center gap-2"><span className="truncate font-display text-xl font-bold">{me.name}</span><PlanBadge isPro={me.isPro} /></span>
              <span className="truncate text-sm text-muted">{me.email}</span>
              {a?.member_since ? (
                <span className="text-xs text-muted">
                  {new Date(a.member_since).toLocaleDateString("tr-TR", { month: "long", year: "numeric" })} tarihinden beri üye
                  {a.budget_count ? ` · ${a.budget_count} bütçe` : ""}
                </span>
              ) : null}
            </div>
          </div>
          <div className="h-px bg-line" />
          <ProfileForm current={a?.display_name ?? null} />
        </div>
      </Section>

      <Section id="uyelik" title="Üyelik" description="Planını gör, Pro ile gelenleri karşılaştır.">
        <div className={card}>
          <MembershipPanel isPro={me.isPro} status={a?.status ?? "active"} periodEnd={a?.current_period_end ?? null} />
        </div>
      </Section>

      <Section id="ortak" title="Ortak bütçe" description="Eşin ya da ailenle aynı bütçeyi birlikte takip edin. Üyeler aynı hesapları, ödemeleri ve projeksiyonu görür; hatırlatmalar herkese gider.">
        {budgets.length > 1 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Açık bütçe</h3>
            <BudgetSwitcher budgets={budgets} currentId={budget.id} />
          </div>
        ) : null}
        <SharingPanel budgetId={budget.id} budgetName={budget.name} members={members} invites={invites} myRole={myRole} />
        <Link href="/join" className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5 hover:border-primary">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold">Davet koduyla katıl</span>
            <span className="text-xs text-muted">Biri seni bütçesine davet ettiyse kodu ya da bağlantıyı buraya gir</span>
          </span>
          <span aria-hidden className="text-primary">›</span>
        </Link>
      </Section>

      <Section id="guvenlik" title="Giriş ve güvenlik" description="E-posta adresin, şifren ve açık oturumların.">
        <div className={card}>
          <h3 className="text-sm font-semibold">E-posta</h3>
          <EmailForm current={me.email} />
        </div>
        <div className={card}>
          <h3 className="text-sm font-semibold">Şifre</h3>
          <PasswordForm />
        </div>
        <div className={`${card} sm:flex-row sm:items-center sm:justify-between`}>
          <span className="flex flex-col gap-0.5">
            <h3 className="text-sm font-semibold">Oturumlar</h3>
            <span className="text-xs text-muted">Telefonunu kaybettiysen ya da ortak bir bilgisayarda açık kaldıysa her yerden çık.</span>
          </span>
          <SignOutEverywhere />
        </div>
      </Section>

      <Section id="butce" title="Bütçe" description="Dönem başlangıcı, kategoriler ve kart hesaplamaları.">
        <BudgetForm budgetId={budget.id} name={budget.name} periodStartDay={budget.period_start_day} />
        <Link href="/settings/categories" className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5 hover:border-primary">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold">Kategoriler</span>
            <span className="text-xs text-muted">Gider ve gelir kategorileri, alt kategoriler: ekle, düzenle, sırala, sil</span>
          </span>
          <span aria-hidden className="text-primary">›</span>
        </Link>
        <MinRateForm budgetId={budget.id} current={budget.min_payment_rate} countryRate={countryRate} />
      </Section>

      <Section id="gorunum" title="Görünüm" description="Sistem seçiliyse cihazının açık / koyu ayarı izlenir. Seçim bu tarayıcıda saklanır.">
        <div className={card}><div className="max-w-sm"><ThemeToggle /></div></div>
      </Section>

      <Section id="hesap-sil" title="Hesabı sil" description="Hesabını ve yalnızca sana ait bütçeleri kalıcı olarak siler." danger>
        <div className={`${card} border-accent/40`}>
          <DeleteAccount email={me.email} budgetCount={a?.budget_count ?? 0} isPro={me.isPro} />
        </div>
      </Section>
    </>
  );
}
