/**
 * Hatırlatma planlayıcı: yaklaşan ödemelerden cihazda zamanlanacak bildirimleri üretir.
 * Saf fonksiyon; mobil uygulama sonucu yerel bildirim olarak zamanlar.
 */
import type { ISODate } from './dates.ts';
import type { UpcomingRow } from './api.ts';
import type { I18n } from './i18n/index.ts';

export interface ReminderPrefs {
  enabled: boolean;
  /** Son ödemeden kaç gün önce (0: yalnızca o gün). 0'dan büyükse o gün de ayrıca hatırlatılır. */
  daysBefore: 0 | 1 | 3;
  /** Bildirim saati (yerel) */
  hour: number;
  /** Hesap kesim gününde bilgi ver */
  statementCut: boolean;
}

export const defaultReminderPrefs: ReminderPrefs = { enabled: false, daysBefore: 1, hour: 9, statementCut: false };

export interface PlannedReminder {
  id: string;
  at: Date;
  title: string;
  body: string;
}

/** iOS bir uygulama için en fazla 64 bildirim tutar; pay bırakılır */
export const MAX_REMINDERS = 60;

function localDate(iso: ISODate, minusDays: number, hour: number): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d - minusDays, hour, 0, 0, 0);
}

export function planReminders(upcoming: UpcomingRow[], prefs: ReminderPrefs, i18n: Pick<I18n, 't' | 'f'>, now: Date = new Date()): PlannedReminder[] {
  if (!prefs.enabled) return [];
  const { t, f } = i18n;
  const when = (n: number) => (n === 0 ? t('reminders.today') : n === 1 ? t('reminders.tomorrow') : t('reminders.inDays', { count: n }));
  const out: PlannedReminder[] = [];
  const offsets = prefs.daysBefore > 0 ? [prefs.daysBefore, 0] : [0];

  for (const u of upcoming) {
    const approx = u.is_estimate ? '~' : '';
    const amount = u.amount != null && u.amount > 0 ? `${approx}${f.money(u.amount)}` : null;

    if (u.kind === 'card_statement') {
      if (!prefs.statementCut) continue;
      const at = localDate(u.due_date, 0, prefs.hour);
      if (at <= now) continue;
      out.push({
        id: `cut:${u.title}:${u.due_date}`,
        at,
        title: t('reminders.cutTitle', { title: u.title }),
        body: amount ? t('reminders.cutBody', { amount }) : t('reminders.cutBodyNoAmount'),
      });
      continue;
    }

    for (const off of offsets) {
      const at = localDate(u.due_date, off, prefs.hour);
      if (at <= now) continue;
      const card = u.kind === 'card_due';
      if (u.kind === 'overdraft_due') {
        out.push({
          id: `${u.kind}:${u.title}:${u.due_date}:${off}`,
          at,
          title: t('push.overdraftTitle', { title: u.title, when: when(off) }),
          body: t('push.overdraftBody', { amount: f.money(u.amount ?? 0) }),
        });
        continue;
      }
      out.push({
        id: `${u.kind}:${u.title}:${u.due_date}:${off}`,
        at,
        title: card ? t('reminders.cardDueTitle', { title: u.title, when: when(off) }) : t('reminders.dueTitle', { title: u.title, when: when(off) }),
        body: card
          ? (amount ? t('reminders.cardDueBody', { amount }) : t('reminders.cardDueBodyNoAmount'))
          : `${amount ?? t('reminders.amountUnknown')}${u.account_name ? ` · ${u.account_name}` : ''}`,
      });
    }
  }

  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}
