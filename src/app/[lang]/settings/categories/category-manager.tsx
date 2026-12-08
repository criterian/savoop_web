"use client";

import {
  addCategory, categoryFormFrom, deleteCategory, emptyCategoryForm, entryErrorMessage, groupCategories, moveCategory, moveTargets,
  updateCategory, validateCategory, type CategoryForm, type CategoryKind, type CategoryRow,
} from "@savoop/core";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Pills } from "@/components/pills";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/i18n/client";

type Mode = { type: "edit"; row: CategoryRow } | { type: "delete"; row: CategoryRow } | { type: "add"; parentId: string | null } | null;

const input = "min-h-10 rounded-lg border border-line bg-surface px-3 text-sm outline-none focus:ring-2 focus:ring-primary";
const linkBtn = "min-h-9 rounded-lg px-2 text-xs font-semibold text-primary underline-offset-2 hover:underline disabled:opacity-40";
const iconBtn = "grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-alt hover:text-ink disabled:opacity-30";

export function CategoryManager({ budgetId, rows }: { budgetId: string; rows: CategoryRow[] }) {
  const router = useRouter();
  const { t } = useI18n();
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const groups = groupCategories(rows, kind);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setMode(null);
      router.refresh();
    } catch (err) {
      setError(t.msg(entryErrorMessage(err)));
    } finally {
      setBusy(false);
    }
  }

  const row = (r: CategoryRow, index: number, count: number) => {
    const editing = mode?.type === "edit" && mode.row.id === r.id;
    const deleting = mode?.type === "delete" && mode.row.id === r.id;
    return (
      <li key={r.id} className={`flex flex-col gap-2 py-2 ${r.parent_id ? "ps-6" : ""}`}>
        <div className="flex flex-wrap items-center gap-1">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={`text-sm ${r.parent_id ? "" : "font-semibold"}`}>{r.parent_id ? "↳ " : ""}{r.name}</span>
            <span className="text-xs text-muted">
              {r.usage ? t("categories.usage", { count: r.usage }) : t("categories.noUsage")}
              {!r.parent_id && r.kind === "expense" && !r.include_in_estimate ? ` · ${t("categories.notInEstimate")}` : ""}
            </span>
          </span>
          <button type="button" aria-label={t("categories.moveUp", { name: r.name })} className={iconBtn} disabled={busy || index === 0} onClick={() => run(() => moveCategory(createClient(), r.id, -1))}>↑</button>
          <button type="button" aria-label={t("categories.moveDown", { name: r.name })} className={iconBtn} disabled={busy || index === count - 1} onClick={() => run(() => moveCategory(createClient(), r.id, 1))}>↓</button>
          {!r.parent_id ? <button type="button" className={linkBtn} onClick={() => { setError(null); setMode({ type: "add", parentId: r.id }); }}>{t("categories.addSub")}</button> : null}
          <button type="button" className={linkBtn} onClick={() => { setError(null); setMode({ type: "edit", row: r }); }}>{t("common.edit")}</button>
          <button type="button" className={`${linkBtn} text-accent-text`} onClick={() => { setError(null); setMode({ type: "delete", row: r }); }}>{t("common.delete")}</button>
        </div>
        {editing ? (
          <CategoryEditor
            initial={categoryFormFrom(r)} tops={groups.filter((g) => g.id !== r.id)} canMove={!rows.some((x) => x.parent_id === r.id)}
            busy={busy} submitLabel={t("common.save")} onCancel={() => setMode(null)}
            onSubmit={(f) => run(() => updateCategory(createClient(), r.id, f))}
          />
        ) : null}
        {deleting ? <DeleteBox row={r} rows={rows} busy={busy} onCancel={() => setMode(null)} onDelete={(to) => run(() => deleteCategory(createClient(), r.id, to))} /> : null}
        {mode?.type === "add" && mode.parentId === r.id ? (
          <CategoryEditor
            initial={emptyCategoryForm(kind, r.id)} tops={groups} canMove busy={busy} submitLabel={t("categories.addSubTitle")} onCancel={() => setMode(null)}
            onSubmit={(f) => run(() => addCategory(createClient(), budgetId, f))}
          />
        ) : null}
      </li>
    );
  };

  return (
    <>
      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
        <div className="max-w-xs">
          <Pills<CategoryKind> legend={t("common.type")} name="cat-kind" value={kind}
            options={[{ value: "expense", label: t("categories.kind.expense") }, { value: "income", label: t("categories.kind.income") }]}
            onChange={(k) => { setKind(k); setMode(null); }} />
        </div>
        <p className="text-xs text-muted">
          {t(kind === "expense" ? "categories.expenseNote" : "categories.incomeNote")}
        </p>
        {error ? <p role="alert" className="text-sm text-accent-text">{error}</p> : null}
        {groups.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {groups.map((g, i) => (
              <li key={g.id}>
                <ul className="flex flex-col">
                  {row(g, i, groups.length)}
                  {g.children.map((c, j) => row(c, j, g.children.length))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t("categories.empty")}</p>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold">{t(kind === "expense" ? "categories.addExpense" : "categories.addIncome")}</h2>
        <CategoryEditor
          key={kind} initial={emptyCategoryForm(kind)} tops={groups} canMove busy={busy} submitLabel={t("common.add")} resetOnSubmit
          onSubmit={(f) => run(() => addCategory(createClient(), budgetId, f))}
        />
      </section>
    </>
  );
}

function CategoryEditor({ initial, tops, canMove, busy, submitLabel, onSubmit, onCancel, resetOnSubmit }: {
  initial: CategoryForm; tops: CategoryRow[]; canMove: boolean; busy: boolean; submitLabel: string;
  onSubmit: (f: CategoryForm) => void; onCancel?: () => void; resetOnSubmit?: boolean;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl bg-surface-alt p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const r = validateCategory(form);
        if (!r.ok) return setError(r.errors.name ? t.msg(r.errors.name) : t("categories.check"));
        setError(null);
        onSubmit(r.value);
        if (resetOnSubmit) setForm(initial);
      }}
    >
      <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-semibold">
        {t("common.name")}
        <input autoFocus value={form.name} maxLength={40} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={input} />
      </label>
      {canMove ? (
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("categories.parent")}
          <select value={form.parentId ?? ""} onChange={(e) => setForm((f) => ({ ...f, parentId: e.target.value || null }))} className={input}>
            <option value="">{t("categories.noParent")}</option>
            {tops.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      ) : null}
      {form.kind === "expense" && !form.parentId ? (
        <label className="flex min-h-10 items-center gap-2 text-xs">
          <input type="checkbox" checked={form.includeInEstimate} onChange={(e) => setForm((f) => ({ ...f, includeInEstimate: e.target.checked }))} />
          {t("categories.includeInEstimate")}
        </label>
      ) : null}
      <button type="submit" disabled={busy} className="min-h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-60">{submitLabel}</button>
      {onCancel ? <button type="button" onClick={onCancel} className="min-h-10 px-2 text-sm font-semibold text-primary">{t("common.cancel")}</button> : null}
      {error ? <p role="alert" className="w-full text-xs text-accent-text">{error}</p> : null}
    </form>
  );
}

function DeleteBox({ row, rows, busy, onCancel, onDelete }: {
  row: CategoryRow; rows: CategoryRow[]; busy: boolean; onCancel: () => void; onDelete: (moveTo: string | null) => void;
}) {
  const children = rows.filter((r) => r.parent_id === row.id);
  const used = row.usage + children.reduce((s, c) => s + c.usage, 0);
  const { t } = useI18n();
  const [to, setTo] = useState("");
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-accent bg-accent-soft p-3 text-sm">
      <p>
        {t.rich(children.length ? "categories.deleteWithChildren" : "categories.deleteOne", { name: <span key="n" className="font-semibold">{row.name}</span>, count: children.length })}
        {used ? ` ${t("categories.deleteUsage", { count: used })}` : ""}
      </p>
      {used ? (
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("categories.moveTo")}
          <select value={to} onChange={(e) => setTo(e.target.value)} className={input}>
            <option value="">{t("categories.dontMove")}</option>
            {moveTargets(rows, row).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
      ) : null}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => onDelete(to || null)} className="min-h-10 rounded-lg bg-accent px-4 text-sm font-semibold text-white disabled:opacity-60">{t("common.delete")}</button>
        <button type="button" onClick={onCancel} className="min-h-10 px-2 text-sm font-semibold text-primary">{t("common.cancel")}</button>
      </div>
    </div>
  );
}
