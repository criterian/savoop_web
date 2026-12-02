"use client";

import {
  accountChoices, addRecurring, emptyRecurringForm, entryErrorMessage, intervalLabel, monthlyEquivalent, parseAmount, recurringFormFrom, recurringIntervals, recurringKindLabel, updateRecurring, validateRecurring,
  type AccountRow, type CardSummary, type RecurringForm as Form, type RecurringKind, type RecurringRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, Field, Notice } from "@/components/form";
import { createClient } from "@/lib/supabase/client";

const kinds: RecurringKind[] = ["income", "fixed_expense", "variable_expense"];
const copy: Record<RecurringKind, { name: string; amount: string; day: string; hint?: string }> = {
  income: { name: "ör. Maaş", amount: "Aylık tutar (₺)", day: "Hesaba geçtiği gün" },
  fixed_expense: { name: "ör. Kira, telefon", amount: "Aylık tutar (₺)", day: "Ödeme günü" },
  variable_expense: {
    name: "ör. Elektrik, su", amount: "Ortalama tutar (₺)", day: "Son ödeme günü",
    hint: "İlk tahmin olarak kullanılır. Gerçek faturalar girildikçe son 3 ayın ortalaması alınır.",
  },
};

export function RecurringForm({
  budgetId, cards, accounts, editing,
}: { budgetId: string; cards: CardSummary[]; accounts: AccountRow[]; editing?: RecurringRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? recurringFormFrom(editing) : emptyRecurringForm("income")));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const t = copy[form.kind];
  const periodic = form.interval > 1;
  const bind = (k: "name" | "amount" | "dayOfMonth" | "monthsCount" | "firstDue") => ({
    name: `rec-${k}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
    error: errors[k],
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = validateRecurring(form);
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
        router.push("/recurring");
      } else {
        await addRecurring(createClient(), budgetId, r.value);
        setForm(emptyRecurringForm(form.kind));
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
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : "Ekle"}</h2>
      <fieldset hidden={!!editing} className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">Tür</legend>
        <div className="flex flex-wrap gap-2">
          {kinds.map((k) => (
            <label
              key={k}
              className={`flex min-h-10 cursor-pointer items-center rounded-full border px-4 text-sm font-semibold has-focus-visible:ring-2 has-focus-visible:ring-primary ${
                form.kind === k ? "border-primary bg-primary-soft text-primary-strong" : "border-line"
              }`}
            >
              <input
                type="radio" name="rec-kind" value={k} checked={form.kind === k} className="sr-only"
                onChange={() => setForm((f) => ({ ...f, kind: k }))}
              />
              {recurringKindLabel[k]}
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
          <Field label={editing ? "Sıradaki ödeme tarihi" : "İlk ödeme tarihi"} placeholder="GG.AA.YYYY" inputMode="numeric" maxLength={10}
            hint="Gün ve ay buradan alınır; sonraki ödemeler aynı günde tekrarlanır." {...bind("firstDue")} />
        ) : (
          <Field label={t.day} placeholder="1–31" inputMode="numeric" maxLength={2} {...bind("dayOfMonth")} />
        )}
        <Field
          label={periodic ? "Kaç kez ödenecek? (isteğe bağlı)" : "Kaç ay sürecek? (isteğe bağlı)"} placeholder="Süresizse boş bırak" inputMode="numeric" maxLength={3}
          hint={form.kind === "fixed_expense" && !periodic ? "Sözleşmeli hat ya da kredi gibi süreli ödemeler için." : undefined}
          {...bind("monthsCount")}
        />
        {(() => {
          const income = form.kind === "income";
          const onCard = cards.some((c) => c.id === form.accountId);
          return (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">{income ? "Hangi hesaba yatıyor?" : "Nereden ödeniyor?"}</span>
            <select
              name="rec-account"
              value={income && onCard ? "" : form.accountId ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, accountId: e.target.value || null }))}
              className="min-h-12 rounded-xl border border-line bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary"
            >
              {accountChoices(accounts, cards, { cards: !income, baseOnly: true }).map((o) => (
                <option key={o.value ?? "default"} value={o.value ?? ""}>{o.label}</option>
              ))}
            </select>
            {!income && onCard ? (
              <span className="text-xs text-muted">Karttan ödenen gider kartın ekstresine eklenir ve son ödeme gününde görünür.</span>
            ) : null}
          </label>
          );
        })()}
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      {editing ? (
        <Notice>Tutar değişikliği önümüzdeki aylara uygulanır; gün, süre ya da hesap değişirse gelecek tekrarlar yeniden planlanır. Geçmiş ve tutarı girilmiş aylar korunur.</Notice>
      ) : null}
      <div className="flex items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/recurring" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
      </div>
    </form>
  );
}
