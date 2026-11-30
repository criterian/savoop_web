import { logo } from "@savoop/core";
import { useId } from "react";

/**
 * Savoop logosu. Yazı rengi `currentColor`dır: koyu zeminde text-white, açık zeminde text-foreground verin.
 * `mark`: yalnızca cüzdan işareti.
 */
export function Logo({ variant = "full", className, title = "Savoop" }: { variant?: "full" | "mark"; className?: string; title?: string }) {
  const id = useId().replace(/:/g, "");
  const icon = `${id}-icon`;
  const loop = `${id}-loop`;
  const { mark } = logo;
  const stops = (s: readonly (readonly [string, string])[]) => s.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />);

  return (
    <svg viewBox={variant === "full" ? logo.viewBox : logo.markViewBox} className={className} role="img" aria-label={title}>
      <defs>
        <linearGradient id={icon} x1="0%" y1="50%" x2="100%" y2="50%">{stops(logo.iconGradient)}</linearGradient>
        <linearGradient id={loop} x1="0%" y1="50%" x2="100%" y2="50%">{stops(logo.loopGradient)}</linearGradient>
      </defs>
      <g transform={logo.markTransform} fill="none" stroke={`url(#${icon})`} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round">
        <path d={mark.s} />
        <path d={mark.tail} />
        <rect x={mark.chip.x} y={mark.chip.y} width={mark.chip.w} height={mark.chip.h} rx={mark.chip.r} strokeWidth={16} />
        <circle cx={mark.dot.cx} cy={mark.dot.cy} r={mark.dot.r} fill={mark.dot.fill} stroke="none" />
      </g>
      {variant === "full" ? (
        <>
          <path d={logo.sav} fill="currentColor" />
          <path d={logo.loop} transform={logo.wordTransform} fill="none" stroke={`url(#${loop})`} strokeWidth={24} strokeLinecap="round" strokeLinejoin="round" />
          <path d={logo.p} fill="currentColor" />
        </>
      ) : null}
    </svg>
  );
}
