"use client";

import {
  addRecurring, emptyRecurringForm, entryErrorMessage, intervalLabel, monthlyEquivalent, parseAmount, recurringFormFrom, recurringIntervals, updateRecurring, validateRecurring,
  type AccountRow, type CardSummary, type RecurringForm as Form, type RecurringKind, type RecurringRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";
import { accountSearchOptions } from "@/lib/account-options";

// Abonelik, sabit giderin işaretli hâlidir
const types: { value: RecurringType; label: string }[] = [
  { value: "income", label: "Gelir" }, { value: "fixed_expense", label: "Sabit gider" },
  { value: "subscription", label: "Abonelik" }, { value: "variable_expense", label: "Fatura" },
];
const typeOf = (f: Form): RecurringType => (f.kind === "fixed_expense" && f.isSubscription ? "subscription" : f.kind);
const copy: Record<RecurringType, { name: string; amount: string; day: string; hint?: string }> = {
  income: { name: "ör. Maaş", amount: "Aylık tutar (₺)", day: "Hesaba geçtiği gün" },
  fixed_expense: { name: "ör. Kira, aidat", amount: "Aylık tutar (₺)", day: "Ödeme günü" },
  subscription: { name: "ör. Netflix, Spotify", amount: "Aylık ücret (₺)", day: "Yenilenme günü", hint: "Her ay aynı tutar; zam gelirse düzenleyip yeni ücreti yaz." },
  variable_expense: {
    name: "ör. Elektrik, su, doğalgaz", amount: "Ortalama tutar (₺)", day: "Son ödeme günü",
    hint: "İlk tahmin olarak kullanılır. Gerçek faturalar girildikçe son 3 ayın ortalaması alınır.",
  },
};

export type RecurringType = RecurringKind | "subscription";

export function RecurringForm({
  budgetId, cards, accounts, editing, initialType = "income", onlyTypes, basePath = "/recurring", title,
}: {
  budgetId: string; cards: CardSummary[]; accounts: AccountRow[]; editing?: RecurringRow | null;
  /** yeni kayıtta başlangıç türü */
  initialType?: RecurringType;
  /** gösterilecek türler (Ödemeler sayfasında yalnızca abonelik ve fatura) */
  onlyTypes?: RecurringType[];
  /** kaydedince / vazgeçince dönülecek sayfa */
  basePath?: string;
  title?: string;
}) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? recurringFormFrom(editing)
    : initialType === "subscription" ? emptyRecurringForm("fixed_expense", true) : emptyRecurringForm(initialType)));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const type = typeOf(form);
  const t = copy[type];
  const periodic = form.interval > 1;
  const onCard = cards.some((c) => c.id === form.accountId);
  const billOnCard = onCard && form.kind === "variable_expense";
  // Düzenlemede yalnızca sabit gider ile abonelik arasında geçilebilir
  const allowed = onlyTypes ? types.filter((x) => onlyTypes.includes(x.value)) : types;
  const typeOptions = editing ? (editing.kind === "fixed_expense" ? types.filter((x) => x.value === "fixed_expense" || x.value === "subscription") : []) : allowed;
  const bind = (k: "name" | "amount" | "dayOfMonth" | "monthsCount" | "firstDue" | "chargeDay") => ({
    name: `rec-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    // Çekim günü yalnızca karttan ödenen faturada anlamlı
    const r = validateRecurring(billOnCard ? form : { ...form, chargeDay: "" });
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setMsg(null);
    try {
      if (editing) {
        await updateRecurring(createClient(), editing.id, r.value);
        router.push(basePath);
      } else {
        await addRecurring(createClient(), budgetId, r.value);
        setForm(emptyRecurringForm(form.kind, form.isSubscription));
        setMsg({ text: `${r.value.name} eklendi.`, tone: "info" });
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
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : title ?? "Ekle"}</h2>
      <fieldset hidden={!typeOptions.length} className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">Tür</legend>
        <div className="flex flex-wrap gap-2">
          {typeOptions.map(({ value: k, label }) => (
            <label
              key={k}
              className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${
                type === k ? "border-primary bg-primary-soft text-primary-strong" : "border-line"
              }`}
            >
              <input
                type="radio" name="rec-kind" value={k} checked={type === k} className="sr-only"
                onChange={() => setForm((f) => ({ ...f, kind: k === "subscription" ? "fixed_expense" : k, isSubscription: k === "subscription" }))}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">Sıklık</legend>
        <div className="flex flex-wrap gap-2">
          {recurringIntervals.map((iv) => (
            <label
              key={iv}
              className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${
                form.interval === iv ? "border-primary bg-primary-soft text-primary-strong" : "border-line"
              }`}
            >
              <input type="radio" name="rec-interval" value={iv} checked={form.interval === iv} className="sr-only"
                onChange={() => setForm((f) => ({ ...f, interval: iv }))} />
              {intervalLabel[iv]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad" placeholder={periodic ? "ör. Kasko, MTV, emlak vergisi" : t.name} {...bind("name")} />
        <Field
          label={periodic ? "Her seferinde tutar (₺)" : t.amount} placeholder="ör. 22.000" inputMode="decimal"
          hint={periodic && parseAmount(form.amount)
            ? `Aylık karşılığı ${monthlyEquivalent(parseAmount(form.amount)!, form.interval).toLocaleString("tr-TR")} ₺; her ay bu kadar kenara koyarsan ödeme ayında sıkışmazsın.`
            : t.hint}
          {...bind("amount")}
        />
        {periodic ? (
          <DateField label={editing ? "Sıradaki ödeme tarihi" : "İlk ödeme tarihi"}
            hint="Gün ve ay buradan alınır; sonraki ödemeler aynı günde tekrarlanır." {...bind("firstDue")} />
        ) : (
          <Field label={onCard && type === "subscription" ? "Karttan çekim günü" : t.day} placeholder="1–31" inputMode="numeric" maxLength={2} {...bind("dayOfMonth")} />
        )}
        <Field
          label={periodic ? "Kaç kez ödenecek? (isteğe bağlı)" : "Kaç ay sürecek? (isteğe bağlı)"} placeholder="Süresizse boş bırak" inputMode="numeric" maxLength={3}
          hint={type === "fixed_expense" && !periodic ? "Sözleşmeli hat ya da kredi gibi süreli ödemeler için." : undefined}
          {...bind("monthsCount")}
        />
        <SearchSelect
          name="rec-account" label={form.kind === "income" ? "Hangi hesaba yatıyor?" : "Nereden ödeniyor?"}
          value={form.kind === "income" && onCard ? "" : form.accountId ?? ""}
          options={accountSearchOptions(accounts, cards, { cards: form.kind !== "income", baseOnly: true })} searchPlaceholder="Hesap ya da kart ara"
          hint={form.kind !== "income" && onCard ? "Karttan ödenen gider kartın ekstresine eklenir ve son ödeme gününde görünür." : undefined}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
      </div>
      {billOnCard ? (
        <Field label="Karttan çekim günü (isteğe bağlı)" placeholder="1–31" inputMode="numeric" maxLength={2}
          hint="Faturanın kesilip karttan çekildiği gün; hangi ekstreye gireceği buna göre belirlenir. Boşsa son ödeme günü kullanılır."
          {...bind("chargeDay")} />
      ) : null}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editing ? (
        <Notice>Tutar değişikliği önümüzdeki aylara uygulanır; gün, süre ya da hesap değişirse gelecek tekrarlar yeniden planlanır. Geçmiş ve tutarı girilmiş aylar korunur.</Notice>
      ) : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href={basePath} className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
      </div>
    </form>
  );
}
