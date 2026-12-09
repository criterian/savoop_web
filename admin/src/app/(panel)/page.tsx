import type { Metadata } from "next";
import Link from "next/link";

import { SignupChart } from "@/components/signup-chart";
import { Breakdown, Card, PageHeader, Stat } from "@/components/ui";
import { rpc, type Overview } from "@/lib/admin";
import { fmt, languageNames, platformNames, providerNames } from "@/lib/format";

export const metadata: Metadata = { title: "Genel bakış" };

const countryNames = new Intl.DisplayNames(["tr"], { type: "region" });

export default async function OverviewPage() {
  const o = await rpc<Overview>("admin_overview");
  const countries = Object.fromEntries(Object.keys(o.countries).map((c) => [c, countryNames.of(c) ?? c]));
  return (
    <>
      <PageHeader title="Genel bakış" description="Kullanıcılar, üyelikler ve kullanım. Kişisel finans verileri burada yer almaz." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Kullanıcı" value={fmt.num(o.users_total)} hint={`Son 7 günde ${o.users_new_7d}, son 30 günde ${o.users_new_30d} yeni`} />
        <Stat label="Aktif (7 gün)" value={fmt.num(o.active_7d)} hint={`Bugün ${o.active_1d} · 30 günde ${o.active_30d}`} />
        <Stat label="Pro üye" value={fmt.num(o.pro_active)}
          hint={o.users_total ? `Pro oranı %${Math.round((o.pro_active / o.users_total) * 100)}` : undefined} />
        <Stat
          label="Yeni geri bildirim"
          value={<Link href="/feedback?status=new" className="hover:underline">{fmt.num(o.feedback_new)}</Link>}
          hint={`${o.budgets_total} bütçe · ${o.budgets_shared} ortak`}
        />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Son 30 günde yeni kayıtlar" className="lg:col-span-2">
          <SignupChart data={o.signups_30d} />
        </Card>
        <Card title="Pro üyeliğin kaynağı">
          <Breakdown data={o.pro_by_provider} names={providerNames} />
        </Card>
        <Card title="Dil">
          <Breakdown data={o.languages} names={languageNames} />
        </Card>
        <Card title="Bildirim izni veren cihazlar">
          <Breakdown data={o.platforms} names={platformNames} />
        </Card>
        <Card title="Bütçe ülkesi">
          <Breakdown data={o.countries} names={countries} />
        </Card>
      </div>
    </>
  );
}
