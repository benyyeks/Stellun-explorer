import { cpSeries, type CpPoint, type Pt } from "@/lib/flow/cp-series";

/** Pressure coefficient against x/c. Suction (negative Cp) is drawn at the top, as in aerodynamics texts. */
export function CpChart({ midpoints, cp }: { midpoints: Pt[]; cp: number[] }) {
  const s = cpSeries(midpoints, cp);
  if (!s.upper.length) return null;
  const w = 340;
  const h = 160;
  const pad = { l: 34, r: 10, t: 10, b: 24 };
  const span = s.xMax - s.xMin || 1;
  const x = (v: number) => pad.l + ((v - s.xMin) / span) * (w - pad.l - pad.r);
  const lo = Math.min(s.cpMin, 0) - 0.15;
  const hi = Math.max(s.cpMax, 0) + 0.15;
  const y = (c: number) => pad.t + ((c - lo) / (hi - lo)) * (h - pad.t - pad.b);
  const path = (pts: CpPoint[]) =>
    pts.map((p, i) => `${i === 0 ? "M" : "L"} ${x(p.x).toFixed(1)} ${y(p.cp).toFixed(1)}`).join(" ");
  const ticks = [1, 0, -1, -2].filter((t) => t >= lo && t <= hi);
  return (
    <>
      <svg className="flow-chart" viewBox={`0 0 ${w} ${h}`} width="100%" height={h} role="img" aria-label="Pressure coefficient along the surface">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "rgba(148,163,184,0.5)" : "rgba(148,163,184,0.15)"} />
            <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fill="rgba(148,163,184,0.8)" fontSize="9">{t}</text>
          </g>
        ))}
        <path d={path(s.upper)} fill="none" stroke="#38bdf8" strokeWidth="2" />
        <path d={path(s.lower)} fill="none" stroke="#f59e0b" strokeWidth="2" />
        <text x={pad.l} y={h - 6} fill="rgba(148,163,184,0.8)" fontSize="10">0</text>
        <text x={w - pad.r} y={h - 6} textAnchor="end" fill="rgba(148,163,184,0.8)" fontSize="10">1</text>
        <text x={(pad.l + w - pad.r) / 2} y={h - 6} textAnchor="middle" fill="rgba(148,163,184,0.8)" fontSize="10">x/c</text>
      </svg>
      <p className="flow-cp-legend">Upper surface (blue) · lower surface (amber) · Cp = 1 − (V/V∞)², suction up</p>
    </>
  );
}
