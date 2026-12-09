"use client";

import { fetchAppStatus, localized, type Announcement } from "@savoop/core";
import { useEffect, useState } from "react";

import { useI18n } from "@/i18n/client";
import { createClient } from "@/lib/supabase/client";

const KEY = "savoop-dismissed-announcements";

function dismissed(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Yönetim panelinden yayınlanan duyurular; kapatılan bu tarayıcıda bir daha gösterilmez */
export function AnnouncementBar() {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<Announcement[]>([]);

  useEffect(() => {
    let live = true;
    fetchAppStatus(createClient(), "web").then((s) => {
      if (!live || !s) return;
      const hidden = new Set(dismissed());
      setItems(s.announcements.filter((a) => !hidden.has(a.id)));
    });
    return () => {
      live = false;
    };
  }, []);

  const dismiss = (id: string) => {
    setItems((list) => list.filter((a) => a.id !== id));
    try {
      // Yalnızca son 50 kimlik tutulur
      localStorage.setItem(KEY, JSON.stringify([...dismissed(), id].slice(-50)));
    } catch {
      // depolama kapalıysa yalnızca bu sayfada gizlenir
    }
  };

  if (!items.length) return null;
  return (
    <div className="flex flex-col gap-2">
      {items.map((a) => {
        const body = localized(a.body, locale);
        return (
          <div
            key={a.id}
            role={a.tone === "warning" ? "alert" : "status"}
            className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${
              a.tone === "warning" ? "border-accent/40 bg-accent-soft text-ink" : "border-line bg-primary-soft text-ink"
            }`}
          >
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{localized(a.title, locale)}</p>
              {body ? <p className="mt-1 whitespace-pre-line text-muted">{body}</p> : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(a.id)}
              aria-label={t("announcement.dismiss")}
              className="-m-1 rounded-lg p-1 text-muted transition hover:bg-surface-alt hover:text-ink"
            >
              <svg aria-hidden viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M5 5l10 10M15 5L5 15" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}
