import type { ReactNode } from "react";

/** Hesap ve kart yüzlerinin ortak görünümü: renkler iki temada da aynı (beyaz yazı okunur kalsın) */
const faces = ["bg-teal", "bg-deep-teal", "bg-ember-deep"];
export const cardFace = (i: number) => faces[i % faces.length];

export const faceButton = "min-h-9 rounded-lg bg-white/15 px-3 text-xs font-semibold leading-9 text-white hover:bg-white/25";

/** Yüzdeki küçük etiket (istatistik dışı, KMH kullanılıyor) */
export function FaceTag({ children }: { children: ReactNode }) {
  return <span className="shrink-0 self-start rounded-md bg-white/20 px-2 py-1 text-xs font-semibold">{children}</span>;
}
