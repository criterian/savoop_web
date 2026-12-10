import type { BankBadge as Badge } from "@savoop/core";

/** Banka rozeti: bankanın renginde baş harfler (logo eklenince yerini alacak). Ad yanında yazdığı için ekran okuyucuya gizli. */
export function BankBadge({ badge, size = 36, ring = false }: { badge: Badge; size?: number; ring?: boolean }) {
  const letters = badge.initials.length;
  return (
    <span
      aria-hidden="true"
      title={badge.label ?? undefined}
      className={`grid shrink-0 place-items-center rounded-full font-semibold leading-none tracking-tight ${ring ? "ring-2 ring-white/70" : ""}`}
      style={{ width: size, height: size, backgroundColor: badge.color, color: badge.ink, fontSize: size * (letters > 2 ? 0.3 : 0.38) }}
    >
      {badge.initials}
    </span>
  );
}
