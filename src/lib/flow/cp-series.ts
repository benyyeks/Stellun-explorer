export type Pt = { x: number; y: number };
export type CpPoint = { x: number; cp: number };
export type CpSeries = {
  upper: CpPoint[];
  lower: CpPoint[];
  xMin: number;
  xMax: number;
  cpMin: number;
  cpMax: number;
};

/**
 * Splits the panel distribution into upper and lower surfaces. The contour runs counter-clockwise from the
 * upper trailing edge, so the upper surface is everything up to the leading edge (smallest x).
 */
export function cpSeries(midpoints: Pt[], cp: number[]): CpSeries {
  const n = Math.min(midpoints.length, cp.length);
  if (n < 3) return { upper: [], lower: [], xMin: 0, xMax: 1, cpMin: 0, cpMax: 0 };
  let le = 0;
  for (let i = 1; i < n; i++) if (midpoints[i]!.x < midpoints[le]!.x) le = i;
  const pick = (from: number, to: number): CpPoint[] => {
    const out: CpPoint[] = [];
    for (let i = from; i <= to; i++) out.push({ x: midpoints[i]!.x, cp: cp[i]! });
    return out.sort((p, q) => p.x - q.x);
  };
  const upper = pick(0, le);
  const lower = pick(le, n - 1);
  let xMin = Infinity;
  let xMax = -Infinity;
  let cpMin = Infinity;
  let cpMax = -Infinity;
  for (let i = 0; i < n; i++) {
    xMin = Math.min(xMin, midpoints[i]!.x);
    xMax = Math.max(xMax, midpoints[i]!.x);
    cpMin = Math.min(cpMin, cp[i]!);
    cpMax = Math.max(cpMax, cp[i]!);
  }
  return { upper, lower, xMin, xMax, cpMin, cpMax };
}
