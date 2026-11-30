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
        variant === "primary" ? "bg-primary text-white hover:bg-primary-strong dark:text-[#0a0f14]" : "text-primary hover:bg-primary-soft"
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
