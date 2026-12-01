import assert from 'node:assert/strict';
import { test } from 'node:test';

import { emptyCategoryForm, groupCategories, moveTargets, validateCategory, type CategoryRow } from '../src/categories.ts';

const rows = [
  { id: 'm', parent_id: null, kind: 'expense', name: 'Market' },
  { id: 'mv', parent_id: 'm', kind: 'expense', name: 'Manav' },
  { id: 'u', parent_id: null, kind: 'expense', name: 'Ulaşım' },
  { id: 'y', parent_id: 'u', kind: 'expense', name: 'Yakıt' },
  { id: 's', parent_id: null, kind: 'income', name: 'Maaş' },
] as CategoryRow[];

test('groupCategories: üst kategoriler ve alt kategorileri', () => {
  const g = groupCategories(rows, 'expense');
  assert.deepEqual(g.map((x) => [x.name, x.children.map((c) => c.name)]), [['Market', ['Manav']], ['Ulaşım', ['Yakıt']]]);
});

test('moveTargets: silinen ve altı hariç, aynı tür, alt kategoriler etiketli', () => {
  assert.deepEqual(moveTargets(rows, rows[0]).map((t) => t.label), ['Ulaşım', 'Ulaşım › Yakıt']);
});

test('validateCategory: boşluk temizlenir, gelirde tahmin kapalı', () => {
  const r = validateCategory({ ...emptyCategoryForm('income'), name: '  Ek   iş ' });
  assert.ok(r.ok && r.value.name === 'Ek iş' && r.value.includeInEstimate === false);
  assert.ok(!validateCategory(emptyCategoryForm()).ok);
});
