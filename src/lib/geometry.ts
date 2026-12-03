/**
 * Build closed 2D polylines for catalog bodies.
 * NACA 4-digit uses the standard thickness and camber equations (chord-normalized).
 */
import type { FlowKind, FlowProfile, Point2 } from "./types";

/** NACA 4-digit airfoil (closed TE). nPoints is points per surface. */
export function naca4Points(code: string, nPoints = 80): Point2[] {
  const c = code.replace(/\D/g, "").padStart(4, "0").slice(0, 4);
  const m = Number(c[0]) / 100; // max camber
  const p = Number(c[1]) / 10; // camber location
  const t = Number(c.slice(2)) / 100; // thickness

  const yt = (x: number) =>
    5 *
    t *
    (0.2969 * Math.sqrt(x) -
      0.126 * x -
      0.3516 * x * x +
      0.2843 * x * x * x -
      0.1036 * x * x * x * x);

  const camber = (x: number): { yc: number; dyc: number } => {
    if (m <= 0 || p <= 0) return { yc: 0, dyc: 0 };
    if (x < p) {
      const yc = (m / (p * p)) * (2 * p * x - x * x);
      const dyc = ((2 * m) / (p * p)) * (p - x);
      return { yc, dyc };
    }
    const yc = (m / ((1 - p) * (1 - p))) * (1 - 2 * p + 2 * p * x - x * x);
    const dyc = ((2 * m) / ((1 - p) * (1 - p))) * (p - x);
    return { yc, dyc };
  };

  const upper: Point2[] = [];
  const lower: Point2[] = [];
  for (let i = 0; i <= nPoints; i++) {
    // Cosine spacing denser at LE
    const beta = (Math.PI * i) / nPoints;
    const x = (1 - Math.cos(beta)) / 2;
    const th = yt(x);
    const { yc, dyc } = camber(x);
    const theta = Math.atan(dyc);
    upper.push({
      x: x - th * Math.sin(theta),
      y: yc + th * Math.cos(theta),
    });
    lower.push({
      x: x + th * Math.sin(theta),
      y: yc - th * Math.cos(theta),
    });
  }
  // TE → upper LE→TE, then lower TE→LE (skip duplicate TE on lower start)
  const pts = [...upper, ...lower.reverse().slice(1)];
  return pts;
}

export function ellipsePoints(axisRatio: number, nPoints = 96): Point2[] {
  const a = 0.5;
  const b = 0.5 / Math.max(axisRatio, 0.2);
  const pts: Point2[] = [];
  for (let i = 0; i < nPoints; i++) {
    const ang = (2 * Math.PI * i) / nPoints;
    pts.push({ x: 0.5 + a * Math.cos(ang), y: b * Math.sin(ang) });
  }
  return pts;
}

export function cylinderPoints(nPoints = 96): Point2[] {
  return ellipsePoints(1, nPoints);
}

/** Resolve drawable polyline for a profile. */
export function profilePolyline(profile: FlowProfile): Point2[] {
  if (profile.points && profile.points.length >= 3) {
    return profile.points;
  }
  const kind: FlowKind = profile.kind;
  if (kind === "airfoil") {
    const code = String(profile.params.naca ?? "0012");
    return naca4Points(code);
  }
  if (kind === "ellipse") {
    const ratio = Number(profile.params.axis_ratio ?? 2);
    return ellipsePoints(ratio);
  }
  if (kind === "cylinder") {
    return cylinderPoints();
  }
  // bluff / custom fallback: unit square centered on chord
  return [
    { x: 0.2, y: -0.2 },
    { x: 0.8, y: -0.2 },
    { x: 0.8, y: 0.2 },
    { x: 0.2, y: 0.2 },
  ];
}

/** Rotate polyline by α (deg) about (0.25, 0) for airfoil-like sections, else centroid. */
export function rotatePolyline(points: Point2[], alphaDeg: number, pivot?: Point2): Point2[] {
  const rad = (alphaDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  let px = pivot?.x;
  let py = pivot?.y;
  if (px === undefined || py === undefined) {
    let sx = 0;
    let sy = 0;
    for (const p of points) {
      sx += p.x;
      sy += p.y;
    }
    px = sx / points.length;
    py = sy / points.length;
  }
  return points.map((p) => {
    const dx = p.x - px!;
    const dy = p.y - py!;
    return { x: px! + dx * c - dy * s, y: py! + dx * s + dy * c };
  });
}
