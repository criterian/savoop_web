"use client";

import { useSyncExternalStore } from "react";

export type ThemeChoice = "light" | "dark" | "system";
const KEY = "savoop-admin-theme";
const EVENT = "savoop-admin-theme-change";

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
    // depolama kapalıysa yalnızca bu sayfa için uygulanır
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

const options: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Açık" },
  { value: "dark", label: "Koyu" },
  { value: "system", label: "Cihaz" },
];

/** Görünüm seçimi: açık, koyu ya da cihazın ayarı (bu tarayıcıda saklanır) */
export function ThemeToggle() {
  const value = useSyncExternalStore(subscribe, read, () => "system" as ThemeChoice);
  return (
    <div role="radiogroup" aria-label="Görünüm" className="flex rounded-xl border border-line bg-surface-alt p-1 text-xs">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => apply(o.value)}
            className={`min-h-7 flex-1 rounded-lg px-2 font-semibold focus-visible:outline-2 focus-visible:outline-primary ${
              on ? "bg-surface text-primary-strong shadow-sm" : "text-muted hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
