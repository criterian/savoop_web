import { fmt } from "@/lib/format";

/** Son 30 gün: gün başına bir çubuk, üzerine gelince tarih ve sayı. unit: "kayıt", "kişi" … */
export function SignupChart({ data, unit = "kayıt", summary }: { data: { day: string; count: number }[]; unit?: string; summary?: string }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  const w = 600;
  const h = 140;
  const gap = 2;
  const bw = w / data.length - gap;
  const label = (d: string) => fmt.date(`${d}T12:00:00Z`);
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h + 1}`} className="h-36 w-full" role="img" aria-label={summary ?? `Son 30 günde ${total} yeni kayıt`}>
        <line x1="0" x2={w} y1={h} y2={h} className="stroke-line" strokeWidth="1" />
        {data.map((d, i) => {
          const bh = d.count ? Math.max(4, (d.count / max) * (h - 8)) : 0;
          const x = i * (bw + gap);
          return (
            <g key={d.day}>
              {/* Üzerine gelme alanı çubuktan büyük */}
              <rect x={x} y={0} width={bw + gap} height={h} fill="transparent">
                <title>{`${label(d.day)}: ${d.count} ${unit}`}</title>
              </rect>
              {bh ? (
                <path
                  d={`M${x},${h} v${-(bh - 4)} q0,-4 4,-4 h${bw - 8} q4,0 4,4 v${bh - 4} z`}
                  className="pointer-events-none fill-primary"
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-2 flex justify-between text-xs text-muted">
        <span>{label(data[0]?.day ?? "")}</span>
        <span>{label(data[data.length - 1]?.day ?? "")}</span>
      </figcaption>
    </figure>
  );
}
