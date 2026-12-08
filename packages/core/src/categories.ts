/**
 * Kategori ve alt kategori yönetimi (iki seviye). Tahmini bütçe üst kategori düzeyindedir.
 */
import type { FieldErrors } from './entries.ts';
import { msg, type MessageKey } from './i18n/translate.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { rpc: (...args: any[]) => any; from: (...args: any[]) => any };
type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: FieldErrors<K> };

export type CategoryKind = 'expense' | 'income';
export const categoryKindKey: Record<CategoryKind, MessageKey> = { expense: 'categories.kind.expense', income: 'categories.kind.income' };

export interface CategoryRow {
  id: string;
  parent_id: string | null;
  kind: CategoryKind;
  name: string;
  include_in_estimate: boolean;
  sort_order: number;
  depth: 0 | 1;
  /** bu kategoriye doğrudan bağlı işlem sayısı */
  usage: number;
}

export async function fetchCategoryTree(db: Db, budgetId: string): Promise<CategoryRow[]> {
  const { data, error } = await db.rpc('category_tree', { p_budget: budgetId });
  if (error) throw new Error(error.message);
  return (data as CategoryRow[]).map((r) => ({ ...r, usage: Number(r.usage) || 0, depth: r.parent_id ? 1 : 0 }));
}

/** Ağacı türe göre gruplar: üst kategoriler ve her birinin alt kategorileri */
export function groupCategories(rows: CategoryRow[], kind: CategoryKind) {
  const tops = rows.filter((r) => r.kind === kind && !r.parent_id);
  return tops.map((top) => ({ ...top, children: rows.filter((r) => r.parent_id === top.id) }));
}

/** Silmede taşınabilecek hedefler: aynı tür, silinen kategori ve alt kategorileri hariç; alt kategoriler "Üst › Alt" */
export function moveTargets(rows: CategoryRow[], deleting: CategoryRow): { id: string; label: string }[] {
  const names = new Map(rows.map((r) => [r.id, r.name]));
  return rows
    .filter((r) => r.kind === deleting.kind && r.id !== deleting.id && r.parent_id !== deleting.id)
    .map((r) => ({ id: r.id, label: r.parent_id ? `${names.get(r.parent_id)} › ${r.name}` : r.name }));
}

export interface CategoryForm {
  kind: CategoryKind;
  name: string;
  parentId: string | null;
  includeInEstimate: boolean;
}

export const emptyCategoryForm = (kind: CategoryKind = 'expense', parentId: string | null = null): CategoryForm => ({
  kind, name: '', parentId, includeInEstimate: true,
});

export const categoryFormFrom = (c: CategoryRow): CategoryForm => ({
  kind: c.kind, name: c.name, parentId: c.parent_id, includeInEstimate: c.include_in_estimate,
});

export function validateCategory(f: CategoryForm): Result<CategoryForm, keyof CategoryForm> {
  const name = f.name.trim().replace(/\s+/g, ' ');
  if (!name) return { ok: false, errors: { name: msg('validation.categoryName') } };
  if (name.length > 40) return { ok: false, errors: { name: msg('validation.nameMax40') } };
  return { ok: true, value: { ...f, name, includeInEstimate: f.kind === 'expense' && f.includeInEstimate } };
}

export async function addCategory(db: Db, budgetId: string, f: CategoryForm): Promise<string> {
  const { data, error } = await db.rpc('add_category', {
    p_budget: budgetId, p_kind: f.kind, p_name: f.name, p_parent: f.parentId, p_include_in_estimate: f.includeInEstimate,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function updateCategory(db: Db, id: string, f: CategoryForm): Promise<void> {
  const { error } = await db.rpc('update_category', {
    p_category: id, p_name: f.name, p_parent: f.parentId, p_include_in_estimate: f.includeInEstimate,
  });
  if (error) throw new Error(error.message);
}

/** Aynı düzeyde bir yukarı (-1) ya da aşağı (1) taşır */
export async function moveCategory(db: Db, id: string, dir: -1 | 1): Promise<void> {
  const { error } = await db.rpc('move_category', { p_category: id, p_dir: dir });
  if (error) throw new Error(error.message);
}

/** Kategoriyi alt kategorileriyle siler; moveTo verilirse işlemler oraya taşınır. Taşınan işlem sayısını döner. */
export async function deleteCategory(db: Db, id: string, moveTo: string | null): Promise<number> {
  const { data, error } = await db.rpc('delete_category', { p_category: id, p_move_to: moveTo });
  if (error) throw new Error(error.message);
  return Number(data) || 0;
}

// ---------------------------------------------------------------- formdan kategori ekleme

/** Türkçe harfleri sadeleştirir: "Kırtasiye" → "kirtasiye" */
const foldTR = (s: string) =>
  s.trim().replace(/İ/g, 'i').toLowerCase().replace(/ı/g, 'i').normalize('NFD').replace(/\p{M}/gu, '');

export interface CreateIntent<V> {
  name: string;
  /** Belirtildiyse bu üst kategorinin altına eklenir */
  parent: { value: V; label: string } | null;
}

/**
 * Arama kutusuna yazılandan eklenecek kategoriyi çıkarır.
 * "Kırtasiye" → üst kategori; "Market > Manav", "Market › Manav", "Market / Manav" → Market altına Manav.
 * Aynı ad zaten varsa (Türkçe harf farkı gözetmeden) ya da üst kategori bulunamazsa null.
 * existing: listedeki etiketler ("Market", "Market › Manav").
 */
export function createIntent<V>(typed: string, parents: { value: V; label: string }[], existing: string[]): CreateIntent<V> | null {
  const text = typed.trim();
  const m = /^(.+?)\s*(?:›|>|\/)\s*(.+)$/.exec(text);
  const has = (label: string) => existing.some((e) => foldTR(e) === foldTR(label));
  if (m) {
    const parent = parents.find((p) => foldTR(p.label) === foldTR(m[1]!));
    const name = m[2]!.trim();
    if (!parent || name.length < 2 || has(`${parent.label} › ${name}`)) return null;
    return { name, parent };
  }
  if (text.length < 2 || existing.some((e) => foldTR(e.split(' › ').pop() ?? e) === foldTR(text))) return null;
  return { name: text, parent: null };
}
