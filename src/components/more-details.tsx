import type { ReactNode } from "react";

/** Uzun listenin devamı: "8 tane daha" ile yerinde açılır */
export function MoreDetails({ more, less, children }: { more: string; less: string; children: ReactNode }) {
  return (
    <details className="group flex flex-col">
      <summary className="flex min-h-10 cursor-pointer list-none items-center text-xs font-semibold text-primary underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
        <span className="group-open:hidden">{more}</span>
        <span className="hidden group-open:inline">{less}</span>
      </summary>
      {children}
    </details>
  );
}
