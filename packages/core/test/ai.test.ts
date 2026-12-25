import { enI18n, trI18n } from './i18n-setup.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { draftIsComplete, draftNotice, draftToExpenseForm, QuickEntryError, runQuickEntry, type QuickEntryDraft } from '../src/ai.ts';

const draft: QuickEntryDraft = {
  kind: 'expense', amount: 1250.5, account_id: 'k1', category_id: 'c1', occurred_on: '2026-12-01',
  occurred_time: null, description: 'Migros', question: null, remaining: 299,
};

test('taslak forma çevrilir', () => {
  assert.deepEqual(draftToExpenseForm(draft, { today: '2026-12-02', time: '14:05' }), {
    kind: 'expense', amount: '1.250,5', accountId: 'k1', categoryId: 'c1', occurredOn: '01.12.2026', occurredTime: '', description: 'Migros',
  });
  assert.equal(draftToExpenseForm(draft, { today: '2026-12-01', time: '14:05' }).occurredTime, '14:05');
  assert.equal(draftToExpenseForm({ ...draft, occurred_time: '09:00' }, { today: '2026-12-01', time: '14:05' }).occurredTime, '09:00');
  assert.ok(draftIsComplete(draft));
  assert.ok(!draftIsComplete({ ...draft, amount: null }));
});

test('sunucu hata kodları anlaşılır', async () => {
  const fail = (status: number, body: unknown) => async () => ({
    data: null, error: { name: 'FunctionsHttpError', context: { status, json: async () => body } },
  });
  await assert.rejects(runQuickEntry(fail(403, { error: 'pro_required' }), 'b', 'x', '2026-12-02'),
    (e: unknown) => e instanceof QuickEntryError && e.code === 'pro_required');
  await assert.rejects(runQuickEntry(fail(404, 'Not found'), 'b', 'x', '2026-12-02'),
    (e: unknown) => e instanceof QuickEntryError && e.code === 'not_configured');
  const ok = await runQuickEntry(async () => ({ data: draft, error: null }), 'b', 'x', '2026-12-02');
  assert.equal(ok.amount, 1250.5);
});

test('yönlendirme uygulamanın dilinde gösterilir, yoksa modelin sorusu', () => {
  const redirected: QuickEntryDraft = { ...draft, amount: null, redirect: 'transfer', question: 'model metni' };
  assert.equal(draftNotice(redirected, enI18n.t), 'This is recorded with “Transfer / payment” under “New entry”.');
  assert.equal(draftNotice({ ...redirected, redirect: 'refund' }, trI18n.t), 'İadeyi kaydetmek için ilgili harcamayı açıp “İade al” seç.');
  assert.ok(!draftIsComplete({ ...draft, redirect: 'debt' }));
  assert.equal(draftNotice({ ...draft, question: 'Tutar ne kadar?' }, enI18n.t), 'Tutar ne kadar?');
  assert.equal(draftNotice(draft, enI18n.t), null);
});
