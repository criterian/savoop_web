import { test } from 'node:test';
import assert from 'node:assert/strict';

import { trI18n } from './i18n-setup.ts';
import { emptyAccountForm, validateAccount } from '../src/accounts.ts';
import { upcomingTitle, type UpcomingRow } from '../src/api.ts';
import { planReminders } from '../src/reminders.ts';

test('KMH ödeme günü: 1–31 arası, nakitte yok sayılır', () => {
  const ok = validateAccount({ ...emptyAccountForm('bank'), name: 'İş', overdraftDueDay: ' 31 ' });
  assert.ok(ok.ok && ok.value.overdraftDueDay === 31);
  for (const bad of ['0', '32', '5,5', 'x']) {
    const r = validateAccount({ ...emptyAccountForm('bank'), name: 'İş', overdraftDueDay: bad });
    assert.equal(!r.ok && r.errors.overdraftDueDay?.key, 'validation.overdraftDueDay', bad);
  }
  const cash = validateAccount({ ...emptyAccountForm('cash'), name: 'Cüzdan', overdraftDueDay: '99' });
  assert.ok(cash.ok && cash.value.overdraftDueDay === null);
});

test('KMH ödeme günü: başlık ve hatırlatma', () => {
  const u: UpcomingRow = {
    due_date: '2026-12-31', kind: 'overdraft_due', title: 'İş Bankası', account_name: 'İş Bankası',
    amount: 90517.52, original_due_date: null, is_estimate: true,
  };
  assert.equal(upcomingTitle(u, trI18n.t), 'İş Bankası · KMH ödemesi');
  const r = planReminders([u], { enabled: true, daysBefore: 1, hour: 9, statementCut: false }, trI18n, new Date(2026, 11, 10));
  const body = `Kullanılan KMH ${trI18n.f.money(90517.52)}. Faiz işlemeden önce hesaba para yatır.`;
  assert.deepEqual(r.map((x) => [x.title, x.body]), [
    ['İş Bankası · KMH ödemesi yarın', body],
    ['İş Bankası · KMH ödemesi bugün', body],
  ]);
});
