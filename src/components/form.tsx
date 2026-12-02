"use client";

import { currencies, formatDateTR, parseDateTR } from "@savoop/core";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

import { SearchSelect } from "@/components/search-select";

export function Field({ label, hint, error, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string | null }) {
  const id = props.id ?? props.name;
  return (
    <label htmlFor={id} className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        className={`min-h-12 rounded-xl border bg-surface px-3.5 text-base outline-none focus:ring-2 focus:ring-primary ${error ? "border-accent" : "border-line"}`}
        {...props}
      />
      {error ? <span className="text-xs text-accent-text">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export function Button({ busy, variant = "primary", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean; variant?: "primary" | "ghost" }) {
  return (
    <button
      aria-busy={busy || undefined}
      disabled={busy || props.disabled}
      className={`min-h-12 rounded-xl px-5 text-sm font-semibold transition disabled:opacity-60 ${
        variant === "primary" ? "bg-primary text-on-primary hover:bg-primary-strong" : "text-primary hover:bg-primary-soft"
      }`}
      {...props}
    >
      {busy ? "Lütfen bekle…" : children}
    </button>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error"; children: ReactNode }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`rounded-xl p-3 text-sm ${tone === "error" ? "bg-accent-soft text-accent-text" : "bg-primary-soft text-primary-strong"}`}>
      {children}
    </p>
  );
}

const common = new Set(["TRY", "USD", "EUR", "GBP"]);
const currencyOptions = currencies.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}`, group: common.has(c.code) ? "Sık kullanılanlar" : "Diğer" }));

/** Para birimi seçimi (aranabilir); disabled iken neden değişmediği hint ile söylenir */
export function CurrencySelect({ name, value, onChange, disabled, hint, label = "Para birimi" }: {
  name: string; value: string; onChange: (code: string) => void; disabled?: boolean; hint?: string; label?: string;
}) {
  return (
    <SearchSelect name={name} label={label} value={value} options={currencyOptions} onChange={onChange} disabled={disabled}
      hint={hint} searchPlaceholder="Para birimi ara (ör. dolar, EUR)" />
  );
}

type TextBind = { name: string; value: string; onChange: (e: { target: { value: string } }) => void; error?: string | null };

/**
 * Takvimden tarih seçimi (tarayıcının yerel seçicisi). Form değeri GG.AA.YYYY olarak kalır,
 * böylece mevcut doğrulama ve bind() yardımcıları aynen çalışır.
 */
export function DateField({ label, hint, disabled, name, value, onChange, error }: TextBind & { label: string; hint?: string; disabled?: boolean }) {
  const iso = parseDateTR(value) ?? "";
  return (
    <label htmlFor={name} className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <input
        id={name} name={name} type="date" lang="tr" value={iso} disabled={disabled} aria-invalid={error ? true : undefined}
        onChange={(e) => onChange({ target: { value: e.target.value ? formatDateTR(e.target.value) : "" } })}
        className={`min-h-12 rounded-xl border bg-surface px-3.5 text-base outline-none focus:ring-2 focus:ring-primary disabled:opacity-60 ${error ? "border-accent" : "border-line"}`}
      />
      {error ? <span className="text-xs text-accent-text">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

/** Saat seçimi (SS:DD, 24 saat); boş bırakılabilir */
export function TimeField({ label, hint, name, value, onChange, error }: TextBind & { label: string; hint?: string }) {
  return (
    <label htmlFor={name} className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <input
        id={name} name={name} type="time" lang="tr" step={60} value={value} aria-invalid={error ? true : undefined}
        onChange={(e) => onChange({ target: { value: e.target.value.slice(0, 5) } })}
        className={`min-h-12 rounded-xl border bg-surface px-3.5 text-base outline-none focus:ring-2 focus:ring-primary ${error ? "border-accent" : "border-line"}`}
      />
      {error ? <span className="text-xs text-accent-text">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  );
}
