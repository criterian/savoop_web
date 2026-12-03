"use client";

import {
  addCategory, addExpense, suggestCategory, emptyCategoryForm, emptyExpenseForm, entryErrorMessage, entryKindLabel, newEntryKinds, expenseFormFrom, updateExpense, validateExpense,
  type AccountRow, type EntryKind, type CardSummary, type CategoryOption, type ExpenseForm as Form, type TransactionRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { QuickEntryBox } from "@/components/quick-entry-box";
import { SearchSelect } from "@/components/search-select";
import { accountSearchOptions } from "@/lib/account-options";
import { createClient } from "@/lib/supabase/client";


export function ExpenseForm({
  budgetId, today, cards, accounts, categories, incomeCategories, editing, initialKind = "expense", isPro = false,
}: {
  budgetId: string; today: string; cards: CardSummary[]; accounts: AccountRow[]; categories: CategoryOption[];
  incomeCategories: CategoryOption[]; editing?: TransactionRow | null; initialKind?: EntryKind; isPro?: boolean;
}) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? expenseFormFrom(editing, accounts.find((a) => a.is_default)?.id) : { ...emptyExpenseForm(today), kind: initialKind }));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  // Seçili hesabın para birimi (null: varsayılan TL hesap)
  const cur = accounts.find((x) => x.id === form.accountId)?.currency ?? "TRY";
  const bind = (k: "amount" | "occurredOn" | "occurredTime" | "description") => ({
    name: `exp-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });

  const income = form.kind === "income";
  const [aiNote, setAiNote] = useState<string | null>(null);
  // Formdan eklenen kategoriler, sayfa yenilenene kadar listeye eklenir
  const [added, setAdded] = useState<{ kind: "expense" | "income"; option: CategoryOption }[]>([]);
  const merge = (list: CategoryOption[], kind: "expense" | "income") => [
    ...list, ...added.filter((a) => a.kind === kind && !list.some((c) => c.id === a.option.id)).map((a) => a.option),
  ];
  const categoryList = merge(income ? incomeCategories : categories, income ? "income" : "expense");

  async function createCategory(name: string, parentId: string | null): Promise<string> {
    const kind = income ? "income" : "expense";
    try {
      const id = await addCategory(createClient(), budgetId, { ...emptyCategoryForm(kind, parentId), name });
      const parentName = parentId ? categoryList.find((c) => c.id === parentId)?.name : null;
      setAdded((a) => [...a, { kind, option: { id, name: parentName ? `${parentName} › ${name}` : name } }]);
      setAutoCategory(false);
      router.refresh();
      return id;
    } catch (err) {
      throw new Error(entryErrorMessage(err));
    }
  }
  const [autoCategory, setAutoCategory] = useState(false);

  // Pro: not yazılıp kategori boşsa geçmiş kayıtlara göre kategori seçilir
  async function autoPickCategory() {
    if (!isPro || form.categoryId || !form.description.trim()) return;
    const id = await suggestCategory(createClient(), budgetId, form.description, income ? "income" : "expense");
    if (id) {
      setForm((f) => (f.categoryId ? f : { ...f, categoryId: id }));
      setAutoCategory(true);
    }
  }
  // Gelir ve gider kategorileri ayrı; tür değişince uymayan kategori ve kart seçimi temizlenir
  const changeKind = (kind: EntryKind) => setForm((f) => ({
    ...f, kind,
    categoryId: (kind === "income") === (f.kind === "income") ? f.categoryId : null,
    accountId: kind === "income" && cards.some((c) => c.id === f.accountId) ? null : f.accountId,
  }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateExpense(form);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await updateExpense(createClient(), editing.id, r.value);
        router.push("/spending");
      } else {
        await addExpense(createClient(), budgetId, r.value);
        // Hesap ve kategori seçimi bir sonraki giriş için kalsın
        setForm((f) => ({ ...emptyExpenseForm(today), kind: f.kind, accountId: f.accountId, categoryId: f.categoryId, occurredOn: f.occurredOn }));
        setMsg({ text: "Kaydedildi.", tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">{entryKindLabel[form.kind]} {editing ? "düzenle" : "ekle"}</h2>
        {/* Tür yalnızca yeni kayıtta seçilir; iade harcamanın üzerinden yapılır */}
        {editing ? null : <div className="flex gap-2" role="radiogroup" aria-label="Tür">
          {newEntryKinds.map((v) => (
            <label key={v} className={`flex min-h-9 cursor-pointer items-center rounded-full border px-3 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${form.kind === v ? "border-primary bg-primary-soft text-primary-strong" : "border-line"}`}>
              <input type="radio" name="exp-kind" value={v} checked={form.kind === v} className="sr-only" onChange={() => changeKind(v)} />
              {entryKindLabel[v]}
            </label>
          ))}
        </div>}
      </div>
      {editing ? null : (
        <QuickEntryBox budgetId={budgetId} isPro={isPro} onClear={() => setAiNote(null)} onDraft={(draft, note) => {
          setForm((f) => ({ ...draft, accountId: draft.accountId ?? f.accountId }));
          setErrors({});
          setMsg(null);
          setAiNote(note);
          setAutoCategory(false);
        }} />
      )}
      {aiNote ? <Notice tone="info">{aiNote}</Notice> : null}
      {income ? (
        <p className="rounded-xl bg-primary-soft p-3 text-sm text-primary-strong">
          İkramiye, hediye, eşya satışı gibi bir kerelik gelirler için. Maaş gibi her ay gelenleri <Link href="/recurring?yeni=gelir#duzenle" className="font-semibold underline">Düzenli gelir</Link> olarak tanımla.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Tutar (${cur === "TRY" ? "₺" : cur})`} placeholder="ör. 450" inputMode="decimal" {...bind("amount")}
          hint={cur !== "TRY" ? `${cur} hesabından: kategori toplamına TCMB kuruyla TL olarak eklenir.` : undefined} />
        <SearchSelect
          name="exp-category" label={income ? "Kategori (isteğe bağlı)" : "Kategori"} value={form.categoryId ?? ""}
          placeholder={income ? "Gelir kategorisi seç" : "Kategori seç"} searchPlaceholder={income ? "Kategori ara" : "Kategori ara (ör. market)"}
          options={[...(income ? [{ value: "", label: "Kategorisiz" }] : []), ...categoryList.map((c) => ({ value: c.id, label: c.name }))]}
          error={errors.categoryId}
          onChange={(v) => { setForm((f) => ({ ...f, categoryId: v || null })); setAutoCategory(false); }}
          hint={autoCategory ? "Geçmiş kayıtlarına göre seçildi" : undefined}
          onCreate={createCategory} createNoun={income ? "gelir kategorisi" : "kategori"} nested
          createParents={categoryList.filter((c) => !c.name.includes(" › ")).map((c) => ({ value: c.id, label: c.name }))}
        />
        {editing?.refund_of ? (
          <p className="self-end rounded-xl bg-surface-alt p-3 text-sm text-muted">İade {editing.account} hesabına yazıldı; hesabı değişmez.</p>
        ) : <SearchSelect
          name="exp-account" label={income ? "Hangi hesaba yattı?" : form.kind === "refund" ? "Hangi hesaba?" : "Nereden ödendi?"} value={form.accountId ?? ""}
          options={accountSearchOptions(accounts, income ? [] : cards)} searchPlaceholder="Hesap ya da kart ara"
          hint={cards.some((c) => c.id === form.accountId) ? "Kart harcaması ekstreye eklenir; ödemesi son ödeme gününde düşer." : undefined}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />}
        <DateField label="Tarih" {...bind("occurredOn")} />
        <TimeField label="Saat (isteğe bağlı)" {...bind("occurredTime")} />
        <Field label="Not (isteğe bağlı)" placeholder={income ? "ör. Yılsonu ikramiyesi" : "ör. Migros"} {...bind("description")} onBlur={autoPickCategory} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/spending" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
      </div>
    </form>
  );
}
