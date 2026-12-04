/**
 * Airfoil / body polylines. x: 0 LE → 1 TE, y up. Closed loops repeat the first point.
 */
import type { FlowKind, FlowProfile, Point2 } from "./types";

/** NACA 4-digit. Order: TE → upper → LE → lower → TE. */
export function naca4Points(code: string, nPoints = 100): Point2[] {
  const c = code.replace(/\D/g, "").padStart(4, "0").slice(0, 4);
  const m = Number(c[0]) / 100;
  const p = Number(c[1]) / 10;
  const t = Number(c.slice(2)) / 100;

  const yt = (x: number) => {
    return (
      5 *
      t *
      (0.2969 * Math.sqrt(x) -
        0.126 * x -
        0.3516 * x * x +
        0.2843 * x * x * x -
        0.1036 * x * x * x * x)
    );
  };

  const camber = (x: number): { yc: number; dyc: number } => {
    if (m <= 1e-12 || p <= 1e-12) return { yc: 0, dyc: 0 };
    if (x < p) {
      return {
        yc: (m / (p * p)) * (2 * p * x - x * x),
        dyc: ((2 * m) / (p * p)) * (p - x),
      };
    }
    return {
      yc: (m / ((1 - p) * (1 - p))) * (1 - 2 * p + 2 * p * x - x * x),
      dyc: ((2 * m) / ((1 - p) * (1 - p))) * (p - x),
    };
  };

  const upper: Point2[] = [];
  const lower: Point2[] = [];
  for (let i = 0; i <= nPoints; i++) {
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

  const pts: Point2[] = [];
  for (let i = upper.length - 1; i >= 0; i--) pts.push(upper[i]!);
  for (let i = 1; i < lower.length; i++) pts.push(lower[i]!);
  pts.push({ ...pts[0]! });
  return pts;
}

export function ellipsePoints(axisRatio: number, nPoints = 120): Point2[] {
  const a = 0.5;
  const b = 0.5 / Math.max(axisRatio, 0.2);
  const pts: Point2[] = [];
  for (let i = 0; i <= nPoints; i++) {
    const ang = -Math.PI / 2 + (2 * Math.PI * i) / nPoints;
    pts.push({ x: 0.5 + a * Math.cos(ang), y: b * Math.sin(ang) });
  }
  return pts;
}

export function cylinderPoints(nPoints = 120): Point2[] {
  return ellipsePoints(1, nPoints);
}

export function profilePolyline(profile: FlowProfile): Point2[] {
  if (profile.points && profile.points.length >= 3) {
    const pts = profile.points.map((p) => ({ x: p.x, y: p.y }));
    const a = pts[0]!;
    const b = pts[pts.length - 1]!;
    if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-9) pts.push({ ...a });
    return pts;
  }
  const kind: FlowKind = profile.kind;
  if (kind === "airfoil") return naca4Points(String(profile.params.naca ?? "0012"));
  if (kind === "ellipse") return ellipsePoints(Number(profile.params.axis_ratio ?? 2));
  if (kind === "cylinder") return cylinderPoints();
  return [
    { x: 0.2, y: -0.15 },
    { x: 0.8, y: -0.15 },
    { x: 0.8, y: 0.15 },
    { x: 0.2, y: 0.15 },
    { x: 0.2, y: -0.15 },
  ];
}

export function rotatePolyline(points: Point2[], alphaDeg: number, pivot?: Point2): Point2[] {
  const rad = (alphaDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  let px = pivot?.x;
  let py = pivot?.y;
  if (px === undefined || py === undefined) {
    let sx = 0,
      sy = 0;
    const n = Math.max(1, points.length - 1);
    for (let i = 0; i < n; i++) {
      sx += points[i]!.x;
      sy += points[i]!.y;
    }
    px = sx / n;
    py = sy / n;
  }
  return points.map((p) => {
    const dx = p.x - px!;
    const dy = p.y - py!;
    // Rotation by −α: a positive angle pitches the leading edge up (freestream is +x).
    return { x: px! + dx * c + dy * s, y: py! - dx * s + dy * c };
  });
}
