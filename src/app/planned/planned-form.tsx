"use client";

import {
  addPlanned, certaintyLabel, deletePlanned, emptyPlannedForm, entryErrorMessage, plannedFormFrom, plannedKindLabel,
  updatePlanned, validatePlanned, type AccountRow, type CardSummary, type PlannedCertainty, type PlannedForm as Form, type PlannedKind,
  type PlannedRow,
} from "@savoop/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button, DateField, Field, Notice, TimeField } from "@/components/form";
import { Pills } from "@/components/pills";
import { createClient } from "@/lib/supabase/client";
import { SearchSelect } from "@/components/search-select";
import { accountSearchOptions } from "@/lib/account-options";

export function PlannedForm({ budgetId, accounts, cards, editing }: { budgetId: string; accounts: AccountRow[]; cards: CardSummary[]; editing?: PlannedRow | null }) {
  const router = useRouter();
  const [form, setForm] = useState<Form>(() => (editing ? plannedFormFrom(editing) : emptyPlannedForm()));
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const income = form.kind === "income";
  const bind = (k: "name" | "amount" | "dueDate" | "dueTime" | "note") => ({
    name: `planned-${k}`, value: form[k], error: errors[k],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value })),
  });

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (editing) router.push("/planned");
      else {
        setForm(emptyPlannedForm(form.kind));
        setMsg({ text: done, tone: "info" });
      }
      router.refresh();
    } catch (err) {
      setMsg({ text: entryErrorMessage(err), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const r = validatePlanned(form);
    if (!r.ok) return setErrors(r.errors);
    setErrors({});
    run(() => (editing ? updatePlanned(createClient(), editing.id, r.value) : addPlanned(createClient(), budgetId, r.value)), `${r.value.name} eklendi.`);
  }

  const onCard = cards.some((c) => c.id === form.accountId);
  return (
    <form id="duzenle" onSubmit={submit} noValidate className={`flex scroll-mt-6 flex-col gap-4 rounded-2xl border bg-surface p-5 ${editing ? "border-primary" : "border-line"}`}>
      <h2 className="text-sm font-semibold">{editing ? `${editing.name} · düzenle` : "Planlı kalem ekle"}</h2>
      {editing ? null : (
        <Pills<PlannedKind> legend="Tür" name="planned-kind" value={form.kind}
          options={(["expense", "income"] as PlannedKind[]).map((k) => ({ value: k, label: plannedKindLabel[k] }))}
          onChange={(kind) => setForm((f) => ({ ...f, kind, accountId: kind === "income" && cards.some((c) => c.id === f.accountId) ? null : f.accountId }))} />
      )}
      <Pills<PlannedCertainty> legend="Ne kadar kesin?" name="planned-certainty" value={form.certainty}
        options={(["expected", "possible"] as PlannedCertainty[]).map((k) => ({ value: k, label: certaintyLabel[k] }))}
        onChange={(certainty) => setForm((f) => ({ ...f, certainty }))} />
      <p className="-mt-2 text-xs text-muted">
        {form.certainty === "expected"
          ? "Bekleniyor: projeksiyona, nakit akışına ve hatırlatmalara girer."
          : "Belki: hesaba katılmaz; projeksiyonda “muhtemellerle” satırında ayrıca gösterilir."}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ad" placeholder={income ? "ör. Prim, serbest iş" : "ör. Kombi bakımı, tatil"} {...bind("name")} />
        <Field label={income ? "Beklenen tutar (₺)" : "Tahmini tutar (₺)"} placeholder="ör. 5.000" inputMode="decimal" {...bind("amount")} />
        <DateField label="Tarih" hint="Tam günü bilmiyorsan o ayın bir gününü seç." {...bind("dueDate")} />
        <TimeField label="Saat (isteğe bağlı)" {...bind("dueTime")} />
        <SearchSelect
          name="planned-account" label={income ? "Hangi hesaba girecek?" : "Nereden ödenecek?"} value={form.accountId ?? ""}
          options={accountSearchOptions(accounts, cards, { cards: !income, baseOnly: true })} searchPlaceholder="Hesap ya da kart ara"
          hint={onCard ? "Karttan ödenecek gider projeksiyonda kartın son ödeme gününün dönemine yazılır." : undefined}
          onChange={(v) => setForm((f) => ({ ...f, accountId: v || null }))}
        />
        <Field label="Not (isteğe bağlı)" {...bind("note")} />
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy}>Kaydet</Button>
        {editing ? <Link href="/planned" className="text-sm font-semibold text-primary">Vazgeç</Link> : null}
        {editing ? (
          <button type="button" disabled={busy} className="ml-auto text-sm font-semibold text-accent-text hover:underline"
            onClick={() => window.confirm(`${editing.name} silinsin mi?`) && run(() => deletePlanned(createClient(), editing.id), "")}>
            Sil
          </button>
        ) : null}
      </div>
    </form>
  );
}
