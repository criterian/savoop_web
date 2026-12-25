import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Tanım bölümlerinin başlığı: solda başlık ve kısa bilgi, sağda her sayfada aynı yerde duran ekleme düğmesi.
 * Düğme formu açar (?yeni=…#form). Hareketler (harcama, taksit, transfer, borç, planlı) + düğmesinden eklenir.
 */
export function DefHead({ title, meta, addLabel, addHref, action }: { title: string; meta?: ReactNode; addLabel?: string; addHref?: string; /** ekleme düğmesinin solundaki ikinci düğme */ action?: { label: string; href: string } }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {meta ? <span className="text-xs text-muted">{meta}</span> : null}
      </div>
      {action ? (
        <Link href={action.href} scroll={false} className="ms-auto flex min-h-9 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-primary hover:bg-surface-alt">{action.label}</Link>
      ) : null}
      {addLabel && addHref ? (
        <Link href={addHref}
          className="flex min-h-9 shrink-0 items-center gap-1 rounded-full bg-primary-soft px-3 text-sm font-semibold text-primary-strong hover:brightness-95">
          <svg aria-hidden viewBox="0 0 24 24" className="size-3.5"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
          {addLabel}
        </Link>
      ) : null}
    </div>
  );
}

/** Hareketlerden oluşan bölümlerdeki not: yeni kayıt sağ alttaki + düğmesinden */
export function MovementHint({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-xs text-muted">
      <span aria-hidden className="grid size-4 shrink-0 place-items-center rounded-full bg-accent text-[0.6rem] font-bold text-white">+</span>
      {children}
    </p>
  );
}
