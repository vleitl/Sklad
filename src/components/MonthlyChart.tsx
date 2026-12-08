import { czk, monthShort } from "@/lib/format";

type Props = { data: { month: string; cost: number; issues: number }[] };

const W = 640;
const H = 220;
const PAD = { top: 24, right: 8, bottom: 28, left: 8 };

/**
 * Sloupcový graf nákladů po měsících. Jedna řada = jedna barva, bez legendy.
 * Hodnota je u posledního a nejvyššího sloupce, ostatní v bublině při najetí / fokusu.
 */
export function MonthlyChart({ data }: Props) {
  if (data.length === 0) return <p className="muted">Za zvolené období nejsou žádná data.</p>;
  const max = Math.max(...data.map((d) => d.cost), 1);
  const band = (W - PAD.left - PAD.right) / data.length;
  const barW = Math.min(24, band * 0.6);
  const plotH = H - PAD.top - PAD.bottom;
  const maxIndex = data.findIndex((d) => d.cost === max);
  const labelled = new Set([maxIndex, data.length - 1]);
  const r = 4;

  return (
    <figure style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Náklady na spotřebu dílů po měsících"
        style={{ width: "100%", height: "auto", display: "block" }}
      >
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="#d7dbe1" />
        {data.map((d, i) => {
          const h = Math.max(0, (d.cost / max) * plotH);
          const x = PAD.left + i * band + (band - barW) / 2;
          const y = H - PAD.bottom - h;
          const rr = Math.min(r, h);
          // Zaoblený jen horní konec, u osy rovný.
          const path =
            h > 0
              ? `M${x},${H - PAD.bottom} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + barW - rr} Q${x + barW},${y} ${x + barW},${y + rr} V${H - PAD.bottom} Z`
              : "";
          return (
            <g key={d.month} tabIndex={0} className="chart-col">
              <title>{`${monthShort(d.month)}: ${czk(d.cost)} (${d.issues} výdejů)`}</title>
              <rect x={PAD.left + i * band} y={PAD.top} width={band} height={plotH} fill="transparent" />
              {path && <path d={path} fill="#257de0" />}
              {labelled.has(i) && d.cost > 0 && (
                <text x={x + barW / 2} y={y - 6} textAnchor="middle" fontSize="12" fill="#1c1f24">
                  {czk(d.cost)}
                </text>
              )}
              <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="#5d6470">
                {monthShort(d.month)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="small muted">Najetím nebo fokusem na sloupec zobrazíte přesnou hodnotu.</figcaption>
    </figure>
  );
}
