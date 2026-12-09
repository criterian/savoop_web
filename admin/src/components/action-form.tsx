"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { buttonClass } from "./ui";

export type ActionState = { ok?: string; error?: string } | null;
export type Action = (prev: ActionState, data: FormData) => Promise<ActionState>;

/** Server action'ı çalıştıran form: sonuç ya da hata formun altında gösterilir */
export function ActionForm({
  action, children, className = "space-y-3", confirm,
}: { action: Action; children: ReactNode; className?: string; confirm?: string }) {
  const [state, run] = useActionState(action, null);
  return (
    <form
      action={run}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      {state?.error ? <p role="alert" className="text-sm text-accent-text">{state.error}</p> : null}
      {state?.ok ? <p role="status" className="text-sm text-ok">{state.ok}</p> : null}
    </form>
  );
}

export function Submit({
  children, className = buttonClass, pendingText = "Kaydediliyor…",
}: { children: ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className} aria-busy={pending}>
      {pending ? pendingText : children}
    </button>
  );
}
