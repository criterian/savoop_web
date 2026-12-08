import { trI18n } from './i18n-setup.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { UpcomingRow } from '../src/api.ts';
import { planReminders, type ReminderPrefs } from '../src/reminders.ts';

const rows: UpcomingRow[] = [
  { due_date: '2026-12-02', kind: 'card_statement', title: 'Bonus', account_name: 'Bonus', amount: 2750, original_due_date: null, is_estimate: true },
  { due_date: '2026-12-05', kind: 'variable_expense', title: 'Elektrik', account_name: null, amount: 1300, original_due_date: null, is_estimate: true },
  { due_date: '2026-12-14', kind: 'card_due', title: 'Bonus', account_name: 'Bonus', amount: 2750, original_due_date: '2026-12-12', is_estimate: false },
];
const now = new Date(2026, 10, 30, 18, 0); // 30 Kas 18:00
const prefs: ReminderPrefs = { enabled: true, daysBefore: 1, hour: 9, statementCut: false };

test('kapalıysa hiç hatırlatma yok', () => {
  assert.deepEqual(planReminders(rows, { ...prefs, enabled: false }, trI18n, now), []);
});

test('bir gün önce ve o gün, saat 09:00; kesim kapalı', () => {
  const r = planReminders(rows, prefs, trI18n, now);
  assert.deepEqual(r.map((x) => [x.at.getDate(), x.at.getHours(), x.title]), [
    [4, 9, 'Elektrik · ödeme yarın'],
    [5, 9, 'Elektrik · ödeme bugün'],
    [13, 9, 'Bonus · son ödeme yarın'],
    [14, 9, 'Bonus · son ödeme bugün'],
  ]);
  assert.match(r[0].body, /~1\.300,00\u00a0₺/);
  assert.match(r[2].body, /Ekstre 2\.750,00\u00a0₺/);
});

test('geçmiş zamanlar atlanır, kesim açık, 3 gün önce', () => {
  const r = planReminders(rows, { ...prefs, daysBefore: 3, statementCut: true }, trI18n, new Date(2026, 11, 2, 10, 0));
  // 2 Ara 09:00 kesim ve 2 Ara 09:00 (Elektrik 3 gün önce) geçti
  assert.deepEqual(r.map((x) => x.title), ['Elektrik · ödeme bugün', 'Bonus · son ödeme 3 gün sonra', 'Bonus · son ödeme bugün']);
});

test('kimlikler benzersiz', () => {
  const r = planReminders(rows, { ...prefs, statementCut: true }, trI18n, now);
  assert.equal(new Set(r.map((x) => x.id)).size, r.length);
});
