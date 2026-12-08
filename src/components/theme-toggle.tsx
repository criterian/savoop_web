"use client";

import { useSyncExternalStore } from "react";
import { useI18n } from "@/i18n/client";

export type ThemeChoice = "light" | "dark" | "system";
const KEY = "savoop-theme";
const EVENT = "savoop-theme-change";

/** Sayfa boyanmadan önce <head> içinde çalışır; seçimi <html data-theme> olarak uygular */
export const themeInitScript = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

function read(): ThemeChoice {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

function apply(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // depolama kapalıysa yalnızca bu oturum için uygulanır
  }
  if (choice === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

const options = [
  { value: "light", label: "theme.light" },
  { value: "dark", label: "theme.dark" },
  { value: "system", label: "theme.system" },
] as const;

/** Görünüm seçimi: açık, koyu ya da cihazın ayarı */
export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const value = useSyncExternalStore(subscribe, read, () => "system" as ThemeChoice);
  return (
    <div role="radiogroup" aria-label={t("theme.label")} className={`flex rounded-xl border border-line bg-surface-alt p-1 ${compact ? "text-xs" : "text-sm"}`}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => apply(o.value)}
            className={`flex-1 rounded-lg px-3 font-semibold focus-visible:outline-2 focus-visible:outline-primary ${compact ? "min-h-8" : "min-h-10"} ${
              on ? "bg-surface text-primary-strong shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {t(o.label)}
          </button>
        );
      })}
    </div>
  );
}
