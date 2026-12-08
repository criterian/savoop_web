/**
 * Ortak bütçe: davet kodu, üyeler ve roller, bütçeler arası geçiş.
 * Tüm işlemler sunucu fonksiyonlarıyla; yetki kontrolü sunucuda.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any };
import { dbErrorMessage } from './db-errors.ts';
import { msg, type MessageKey, type Msg, type Translate } from './i18n/translate.ts';

export type MemberRole = 'owner' | 'editor' | 'viewer';

export interface BudgetMember {
  user_id: string;
  name: string;
  email: string;
  role: MemberRole;
  is_me: boolean;
  joined_at: string;
}

export interface BudgetInvite {
  id: string;
  code: string;
  role: MemberRole;
  created_at?: string;
  expires_at: string;
}

export interface MyBudget {
  id: string;
  name: string;
  role: MemberRole;
  member_count: number;
}

export interface InvitePreview {
  budget_name: string;
  inviter: string;
  role: MemberRole;
  /** valid: kabul edilebilir · member: zaten üyesin · used: kullanılmış / iptal · expired: süresi dolmuş */
  state: 'valid' | 'member' | 'used' | 'expired';
}

export const roleLabelKey: Record<MemberRole, MessageKey> = {
  owner: 'sharing.role.owner',
  editor: 'sharing.role.editor',
  viewer: 'sharing.role.viewer',
};

export const roleHintKey: Record<MemberRole, MessageKey> = {
  owner: 'sharing.roleHint.owner',
  editor: 'sharing.roleHint.editor',
  viewer: 'sharing.roleHint.viewer',
};

async function call<T>(db: Db, fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const fetchMembers = (db: Db, budgetId: string) => call<BudgetMember[]>(db, 'budget_members_overview', { p_budget: budgetId });
export const fetchInvites = (db: Db, budgetId: string) => call<BudgetInvite[]>(db, 'list_budget_invites', { p_budget: budgetId });
export const fetchMyBudgets = (db: Db) => call<MyBudget[]>(db, 'my_budgets');

export async function createInvite(db: Db, budgetId: string, role: 'editor' | 'viewer'): Promise<BudgetInvite> {
  const rows = await call<BudgetInvite[]>(db, 'create_budget_invite', { p_budget: budgetId, p_role: role });
  return rows[0]!;
}

export const revokeInvite = (db: Db, inviteId: string) => call<void>(db, 'revoke_budget_invite', { p_invite: inviteId });
export const setMemberRole = (db: Db, budgetId: string, userId: string, role: MemberRole) =>
  call<void>(db, 'set_member_role', { p_budget: budgetId, p_user: userId, p_role: role });
export const removeMember = (db: Db, budgetId: string, userId: string) =>
  call<void>(db, 'remove_budget_member', { p_budget: budgetId, p_user: userId });

export async function previewInvite(db: Db, code: string): Promise<InvitePreview | null> {
  const rows = await call<InvitePreview[]>(db, 'invite_preview', { p_code: normalizeInviteCode(code) });
  return rows[0] ?? null;
}

/** Daveti kabul eder; katılınan bütçenin id'si döner */
export const acceptInvite = (db: Db, code: string) => call<string>(db, 'accept_budget_invite', { p_code: normalizeInviteCode(code) });

/** "abcd efgh-jkLM" → "ABCD-EFGH-JKLM" */
export function normalizeInviteCode(raw: string): string {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return [c.slice(0, 4), c.slice(4, 8), c.slice(8, 12)].filter(Boolean).join('-');
}

export const isInviteCode = (raw: string) => /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizeInviteCode(raw));

/** Davet bağlantısında kod da varsa (…/join/ABCD-EFGH-JKLM) çıkarır */
export function inviteCodeFrom(text: string): string {
  const m = /join\/([A-Za-z0-9-]{12,16})/.exec(text);
  return normalizeInviteCode(m ? m[1]! : text);
}

export function inviteShareText(t: Translate, code: string, budgetName: string, link?: string | null): string {
  return [
    t('sharing.share.join', { budget: budgetName }),
    link ? t('sharing.share.link', { link }) : null,
    t('sharing.share.code', { code }),
    t('sharing.share.howTo'),
  ].filter(Boolean).join('\n');
}

/** "3 gün kaldı" / "bugün bitiyor" */
export function inviteExpiresLabel(expiresAt: string, now = Date.now()): Msg {
  const days = Math.ceil((Date.parse(expiresAt) - now) / 86_400_000);
  return days <= 1 ? msg('sharing.expiresToday') : msg('sharing.daysLeft', { count: days });
}

/** Sunucu mesajlarını kullanıcıya gösterilecek cümleye çevirir */
export function sharingErrorMessage(e: unknown): Msg {
  const m = e instanceof Error ? e.message : String(e);
  if (/fetch|network/i.test(m)) return msg('errors.network');
  return dbErrorMessage(m) ?? msg('errors.actionFailed');
}
