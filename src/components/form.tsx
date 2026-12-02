import { currencies, currencyLabel } from "@savoop/core";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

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

/** Para birimi seçimi; disabled iken neden değişmediği hint ile söylenir */
export function CurrencySelect({ name, value, onChange, disabled, hint, label = "Para birimi" }: {
  name: string; value: string; onChange: (code: string) => void; disabled?: boolean; hint?: string; label?: string;
}) {
  return (
    <label htmlFor={name} className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <select id={name} name={name} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
        className="min-h-12 rounded-xl border border-line bg-surface px-3 text-base outline-none focus:ring-2 focus:ring-primary disabled:opacity-60">
        {currencies.map((c) => <option key={c.code} value={c.code}>{currencyLabel(c.code)}</option>)}
      </select>
      {hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  );
}
