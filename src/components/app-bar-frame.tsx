"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Yapışık üst çubuk; sayfa kaydırılınca zemin, bulanıklık ve ince çizgi gelir */
export function AppBarFrame({ children }: { children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <header
      data-scrolled={scrolled || undefined}
      className="sticky top-0 z-30 -mx-4 flex items-center gap-4 border-b border-transparent px-4 py-3 transition-[background-color,border-color,box-shadow] duration-200 data-scrolled:border-line data-scrolled:bg-background/85 data-scrolled:shadow-[0_6px_16px_-12px_rgb(0_0_0/0.25)] data-scrolled:backdrop-blur-md md:-mx-8 md:px-8 md:py-4"
    >
      {children}
    </header>
  );
}
