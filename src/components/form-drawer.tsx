"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

import { useI18n } from "@/i18n/client";

/**
 * Tanım ekranlarında ekle/düzenle formu: listenin altına eklenmek yerine geniş ekranda sağdan,
 * dar ekranda alttan açılan panel. Açık olması adresteki ?edit / ?yeni ile belirlenir; kapatınca closeHref'e dönülür.
 * Yerel <dialog> odak tuzağı ve Esc ile kapanmayı kendisi sağlar.
 * Forma giriş yapıldıysa dışarı tıklama ve Esc kapatmaz (yazılanlar kaybolmasın); yalnızca ✕, Vazgeç ya da kaydetme kapatır.
 */
export function FormDrawer({ closeHref, label, children }: { closeHref: string; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { t } = useI18n();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, []);

  // aynı kapanış iki kez (cancel + close olayı) yönlendirmesin
  const closing = useRef(false);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    router.replace(closeHref, { scroll: false });
  };

  // Kullanıcı bir alanı değiştirdi ya da bir seçeneğe bastı
  const touched = useRef(false);
  const touch = () => {
    touched.current = true;
  };
  // Basış da arka planda başlamalı: alandaki yazıyı fareyle seçip dışarıda bırakmak tarayıcıda diyaloğa tıklama sayılır
  const pressedBackdrop = useRef(false);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => {
        // dosya / tarih seçicinin iptali de buraya kabarcıklanır
        if (e.target !== ref.current) return;
        e.preventDefault();
        if (!touched.current) close();
      }}
      // Chrome üst üste Esc'te cancel'ı atlayıp diyaloğu zorla kapatır; tuşu burada durdurmak bunu önler
      onKeyDown={(e) => {
        if (e.key === "Escape" && touched.current) e.preventDefault();
      }}
      // tarayıcı diyaloğu kendisi kapatırsa (ör. Esc'e ikinci basış) adres de güncellenir
      onClose={close}
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === ref.current;
      }}
      onClick={(e) => {
        if (e.target === ref.current && pressedBackdrop.current && !touched.current) close();
      }}
      className="fixed inset-y-0 end-0 start-auto m-0 h-dvh max-h-none w-full max-w-xl bg-transparent p-0 text-ink backdrop:bg-ink/40 backdrop:backdrop-blur-[2px]
        max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:h-auto max-md:max-h-[92dvh] max-md:max-w-none"
    >
      <div className="flex h-full max-h-[inherit] flex-col overflow-y-auto overscroll-contain bg-background shadow-2xl md:rounded-s-3xl max-md:rounded-t-3xl">
        <div className="sticky top-0 z-10 flex items-center justify-between bg-background/95 px-5 pt-3 pb-1 backdrop-blur">
          <span aria-hidden className="mx-auto h-1.5 w-10 rounded-full bg-line md:hidden" />
          <button type="button" onClick={close} aria-label={t("common.close")}
            className="ms-auto grid size-10 place-items-center rounded-full text-muted hover:bg-surface-alt hover:text-ink focus-visible:ring-2 focus-visible:ring-primary">
            <svg aria-hidden viewBox="0 0 24 24" className="size-5"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
          </button>
        </div>
        {/* formların kendi kart çerçevesi panelde gereksiz */}
        <div
          onInput={touch}
          onClick={(e) => {
            if ((e.target as Element).closest("button")) touch();
          }}
          className="flex flex-col gap-4 px-5 pb-8 [&_form#duzenle]:rounded-none [&_form#duzenle]:border-0 [&_form#duzenle]:bg-transparent [&_form#duzenle]:p-0 [&>form]:rounded-none [&>form]:border-0 [&>form]:bg-transparent [&>form]:p-0"
        >
          {children}
        </div>
      </div>
    </dialog>
  );
}
