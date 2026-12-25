import type { Face } from "@savoop/core";
import type { ReactNode } from "react";

import { BankBadge } from "@/components/bank-badge";

/** Hesap ve kart yüzlerinin ortak görünümü: renkler iki temada da aynı (beyaz yazı okunur kalsın) */
const faces = ["bg-teal", "bg-deep-teal", "bg-ember-deep"];
export const cardFace = (i: number) => faces[i % faces.length];

export const faceButton = "min-h-9 rounded-lg bg-white/15 px-3 text-xs font-semibold leading-9 text-white hover:bg-white/25";

/** Yüzdeki küçük etiket (istatistik dışı, KMH kullanılıyor) */
export function FaceTag({ children }: { children: ReactNode }) {
  return <span className="shrink-0 self-start rounded-md bg-white/20 px-2 py-1 text-xs font-semibold">{children}</span>;
}

/** Tanım bölümünün kartları (gelir, gider, kredi, birikim) */
export const FaceGrid = ({ children }: { children: ReactNode }) => <ul className="grid gap-4 sm:grid-cols-2">{children}</ul>;

/** İçeriği çekirdekten (faces.ts) gelen kart; children: alttaki düğmeler */
export function FaceCard({ index, face, children }: { index: number; face: Face; children: ReactNode }) {
  return (
    <li className={`flex min-w-0 flex-col gap-2 rounded-2xl p-5 text-white ${cardFace(index)} ${face.dimmed ? "opacity-60" : ""}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <BankBadge badge={face.badge} size={32} ring />
          <span className="min-w-0 break-words font-semibold">{face.name}</span>
        </span>
        {face.corner ? <span className="shrink-0 text-sm opacity-85">{face.corner}</span> : null}
      </div>
      {face.amount ? (
        <span className="flex flex-col">
          <span className="text-xs opacity-85">{face.label}</span>
          <span className="font-display text-2xl font-semibold tabular-nums">{face.amount}</span>
          {face.note ? <span className="text-xs opacity-85 tabular-nums">{face.note}</span> : null}
        </span>
      ) : null}
      {face.tag ? <FaceTag>{face.tag}</FaceTag> : null}
      {face.progress != null ? (
        <span aria-hidden className="block h-1.5 shrink-0 overflow-hidden rounded-full bg-white/20">
          <span className="block h-1.5 rounded-full bg-white" style={{ width: `${face.progress * 100}%` }} />
        </span>
      ) : null}
      {face.fields.length ? (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-white/10 px-3 py-2 text-sm tabular-nums">
          {face.fields.map((x) => (
            <div key={x.label} className="min-w-0">
              <dt className="text-xs opacity-85">{x.label}</dt>
              <dd className="break-words font-semibold">{x.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {face.line ? <span className="text-xs opacity-85">{face.line}</span> : null}
      <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">{children}</span>
    </li>
  );
}
