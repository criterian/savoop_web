import { logo } from "@savoop/core";
import { useId } from "react";

/**
 * Savoop logosu: "sav" + iç içe iki halka + "p".
 * - Varsayılan: yazı `currentColor` (text-ink verin), döngü halkası temanın birincil rengi (açıkta Teal, koyuda Mist),
 *   birikim halkası Ember. Halkaların geçişlerindeki boşluk maskeyle açılır; her zeminde çalışır.
 * - `onDark`: koyu marka zemini (Deep Teal kahraman alanı) için Sand yazı + Mist halka.
 * - `mark`: yalnızca halkalar.
 */
export function Logo({ variant = "full", onDark = false, className, title = "Savoop" }: {
  variant?: "full" | "mark"; onDark?: boolean; className?: string; title?: string;
}) {
  const id = useId().replace(/:/g, "");
  const { rings: r } = logo;
  const text = onDark ? logo.onDark.text : "currentColor";
  const loop = onDark ? logo.onDark.loop : "var(--primary)";
  const value = "var(--accent)";
  const box = { x: 0, y: -10, width: 200, height: 120 };

  const rings = (
    <g transform={variant === "full" ? logo.ringsTransform : undefined} fill="none" strokeWidth={r.stroke}>
      <circle cx={r.left.cx} cy={r.left.cy} r={r.left.r} style={{ stroke: loop }} mask={`url(#${id}a)`} />
      <circle cx={r.right.cx} cy={r.right.cy} r={r.right.r} style={{ stroke: value }} mask={`url(#${id}b)`} />
      <path d={r.over} style={{ stroke: loop }} />
    </g>
  );

  return (
    <svg viewBox={variant === "full" ? logo.viewBox : logo.markViewBox} className={className} role="img" aria-label={title}>
      <defs>
        <mask id={`${id}a`} maskUnits="userSpaceOnUse" {...box}>
          <rect {...box} fill="#fff" />
          <circle cx={r.right.cx} cy={r.right.cy} r={r.right.r} fill="none" stroke="#000" strokeWidth={r.gap} />
        </mask>
        <mask id={`${id}b`} maskUnits="userSpaceOnUse" {...box}>
          <rect {...box} fill="#fff" />
          <path d={r.over} fill="none" stroke="#000" strokeWidth={r.gap} />
        </mask>
      </defs>
      {variant === "full" ? (
        <>
          <path d={logo.sav} fill={text} />
          {rings}
          <path d={logo.p} fill={text} />
        </>
      ) : rings}
    </svg>
  );
}
