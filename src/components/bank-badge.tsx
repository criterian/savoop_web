import { bankLogoUrl, type BankBadge as Badge } from "@savoop/core";

/** Banka rozeti: bankanın renginde baş harfler (logo eklenince yerini alacak). Ad yanında yazdığı için ekran okuyucuya gizli. */
export function BankBadge({ badge, size = 36, ring = false }: { badge: Badge; size?: number; ring?: boolean }) {
  const letters = badge.initials.length;
  if (badge.logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- depodaki küçük logo; ad yanında yazdığı için alt boş
      <img src={bankLogoUrl(process.env.NEXT_PUBLIC_SUPABASE_URL!, badge.logo)} alt="" title={badge.label ?? undefined} width={size} height={size} loading="lazy"
        className={`shrink-0 rounded-full bg-white object-contain p-[12%] ${ring ? "ring-2 ring-white/70" : "border border-line"}`}
        style={{ width: size, height: size }} />
    );
  }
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
