import type { Metadata } from "next";

import { ActionForm, Submit } from "@/components/action-form";
import { Badge, Card, dangerButtonClass, inputClass, PageHeader } from "@/components/ui";
import { requireAdmin, rpc, type TeamMember } from "@/lib/admin";
import { fmt, roleNames } from "@/lib/format";

import { removeMember, setMember } from "../../actions";

export const metadata: Metadata = { title: "Ekip" };

export default async function TeamPage() {
  const { user } = await requireAdmin("owner");
  const team = await rpc<TeamMember[]>("admin_team");
  return (
    <>
      <PageHeader title="Ekip" description="Panele erişebilen kişiler. Sahip her şeyi yapabilir; destek rolü kullanıcıları ve geri bildirimleri görür, geri bildirimleri yanıtlar." />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Yöneticiler" className="lg:col-span-2">
          <ul className="divide-y divide-line">
            {team.map((m) => (
              <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="font-medium">{m.email}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Badge tone={m.role === "owner" ? "accent" : "primary"}>{roleNames[m.role]}</Badge>
                    {m.mfa ? <Badge tone="ok">İki adımlı doğrulama açık</Badge> : <Badge>Doğrulama henüz kurulmadı</Badge>}
                    <span>{fmt.date(m.created_at)} tarihinden beri</span>
                  </div>
                </div>
                {m.user_id !== user.id ? (
                  <ActionForm action={removeMember} confirm={`${m.email} panele erişimini kaybedecek. Emin misin?`}>
                    <input type="hidden" name="user" value={m.user_id} />
                    <Submit className={dangerButtonClass} pendingText="Çıkarılıyor…">Ekipten çıkar</Submit>
                  </ActionForm>
                ) : (
                  <span className="text-xs text-muted">Sen</span>
                )}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Ekibe ekle ya da rol değiştir">
          <ActionForm action={setMember}>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Savoop hesabının e-postası</span>
              <input name="email" type="email" required className={inputClass} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Rol</span>
              <select name="role" defaultValue="support" className={inputClass}>
                <option value="support">Destek</option>
                <option value="owner">Sahip</option>
              </select>
            </label>
            <p className="text-xs text-muted">Kişinin önce Savoop&apos;ta hesabı olmalı. İlk girişinde iki adımlı doğrulamayı kurması istenir.</p>
            <Submit>Kaydet</Submit>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
