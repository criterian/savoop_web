import { fetchCountryMinRate, isLocale, fetchInvites, fetchMembers, fetchMyBudgets, type BudgetInvite } from "@savoop/core";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { Avatar, PlanBadge } from "@/components/account-menu";
import { AppBar } from "@/components/app-bar";
import { Sidebar } from "@/components/sidebar";
import { LanguageSelect } from "@/components/language-select";
import { NumberFormatSelect } from "@/components/number-format-select";
import { ThemeToggle } from "@/components/theme-toggle";
import { getAccount } from "@/lib/account";
import { requireBudget } from "@/lib/data";
import { LANG_COOKIE } from "@/i18n/cookie";
import { getI18n } from "@/i18n/server";
import type { MessageKey } from "@savoop/core";

import { DeleteAccount, EmailForm, PasswordForm, ProfileForm, SignOutEverywhere } from "./account-forms";
import { BudgetForm } from "./budget-form";
import { MembershipPanel } from "./membership-panel";
import { MinRateForm } from "./min-rate-form";
import { BudgetSwitcher, SharingPanel } from "./sharing-panel";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("nav.settings")} · Savoop` };
}

const sections: { id: string; label: MessageKey }[] = [
  { id: "profil", label: "settings.profile.title" },
  { id: "uyelik", label: "account.membership" },
  { id: "ortak", label: "settings.sharing.title" },
  { id: "guvenlik", label: "settings.security.title" },
  { id: "butce", label: "settings.budget.title" },
  { id: "gorunum", label: "settings.appearance.title" },
  { id: "hesap-sil", label: "settings.delete.title" },
];

export default async function SettingsPage() {
  const { t } = await getI18n();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar active="/settings" />
      <main className="flex min-w-0 max-w-5xl flex-1 flex-col gap-5 px-4 pb-16 pt-2 md:px-8 md:pt-3">
        <AppBar title={t("nav.settings")} eyebrow={t("settings.eyebrow")} />
        <div className="grid gap-8 lg:grid-cols-[11rem_1fr]">
          {/* Bölüm içi gezinme */}
          <nav aria-label={t("settings.sectionsAria")} className="-mx-1 flex gap-1 overflow-x-auto lg:sticky lg:top-24 lg:mx-0 lg:flex-col lg:self-start">
            {sections.map((s) => (
              <a key={s.id} href={`#${s.id}`}
                className={`flex min-h-10 shrink-0 items-center rounded-lg px-3 text-sm hover:bg-surface-alt ${s.id === "hesap-sil" ? "text-accent-text" : "text-muted hover:text-ink"}`}>
                {t(s.label)}
              </a>
            ))}
          </nav>
          <div className="flex min-w-0 flex-col gap-10">
            <Suspense fallback={<p className="text-sm text-muted">{t("common.loading")}</p>}>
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
  const { t, f } = await getI18n();
  const lang = (await cookies()).get(LANG_COOKIE)?.value;

  return (
    <>
      <Section id="profil" title={t("settings.profile.title")} description={t("settings.profile.description")}>
        <div className={card}>
          <div className="flex items-center gap-4">
            <Avatar initials={me.initials} isPro={me.isPro} size="lg" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-center gap-2"><span className="truncate font-display text-xl font-bold">{me.name}</span><PlanBadge isPro={me.isPro} /></span>
              <span className="truncate text-sm text-muted">{me.email}</span>
              {a?.member_since ? (
                <span className="text-xs text-muted">
                  {t("settings.profile.memberSince", { date: f.monthYear(new Date(a.member_since).getUTCFullYear(), new Date(a.member_since).getUTCMonth() + 1) })}
                  {a.budget_count ? ` · ${t("settings.profile.budgetCount", { count: a.budget_count })}` : ""}
                </span>
              ) : null}
            </div>
          </div>
          <div className="h-px bg-line" />
          <ProfileForm current={a?.display_name ?? null} />
        </div>
      </Section>

      <Section id="uyelik" title={t("account.membership")} description={t("settings.membership.description")}>
        <div className={card}>
          <MembershipPanel isPro={me.isPro} status={a?.status ?? "active"} periodEnd={a?.current_period_end ?? null} />
        </div>
      </Section>

      <Section id="ortak" title={t("settings.sharing.title")} description={t("settings.sharing.description")}>
        {budgets.length > 1 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t("settings.sharing.openBudget")}</h3>
            <BudgetSwitcher budgets={budgets} currentId={budget.id} />
          </div>
        ) : null}
        <SharingPanel budgetId={budget.id} budgetName={budget.name} members={members} invites={invites} myRole={myRole} />
        <Link href="/join" className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5 hover:border-primary">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold">{t("settings.sharing.join")}</span>
            <span className="text-xs text-muted">{t("settings.sharing.joinHint")}</span>
          </span>
          <span aria-hidden className="text-primary rtl:rotate-180">›</span>
        </Link>
      </Section>

      <Section id="guvenlik" title={t("settings.security.title")} description={t("settings.security.description")}>
        <div className={card}>
          <h3 className="text-sm font-semibold">{t("auth.email")}</h3>
          <EmailForm current={me.email} />
        </div>
        <div className={card}>
          <h3 className="text-sm font-semibold">{t("auth.password")}</h3>
          <PasswordForm />
        </div>
        <div className={`${card} sm:flex-row sm:items-center sm:justify-between`}>
          <span className="flex flex-col gap-0.5">
            <h3 className="text-sm font-semibold">{t("settings.security.sessions")}</h3>
            <span className="text-xs text-muted">{t("settings.security.sessionsHint")}</span>
          </span>
          <SignOutEverywhere />
        </div>
      </Section>

      <Section id="butce" title={t("settings.budget.title")} description={t("settings.budget.description")}>
        <BudgetForm budgetId={budget.id} name={budget.name} periodStartDay={budget.period_start_day} />
        <Link href="/settings/categories" className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-5 hover:border-primary">
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold">{t("categories.title")}</span>
            <span className="text-xs text-muted">{t("settings.budget.categoriesHint")}</span>
          </span>
          <span aria-hidden className="text-primary rtl:rotate-180">›</span>
        </Link>
        <MinRateForm budgetId={budget.id} current={budget.min_payment_rate} countryRate={countryRate} />
      </Section>

      <Section id="gorunum" title={t("settings.appearance.title")} description={t("settings.appearance.description")}>
        <div className={card}>
          <div className="max-w-sm"><LanguageSelect current={isLocale(lang) ? lang : null} /></div>
          <div className="max-w-sm"><NumberFormatSelect /></div>
          <div className="max-w-sm"><ThemeToggle /></div>
        </div>
      </Section>

      <Section id="hesap-sil" title={t("settings.delete.title")} description={t("settings.delete.description")} danger>
        <div className={`${card} border-accent/40`}>
          <DeleteAccount email={me.email} budgetCount={a?.budget_count ?? 0} isPro={me.isPro} />
        </div>
      </Section>
    </>
  );
}
