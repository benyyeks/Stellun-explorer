/**
 * Steady 2D incompressible vortex-panel method (educational).
 * Constant-strength vortex panels + impermeability at collocation points.
 * Airfoils: Kutta condition at the trailing edge.
 * Returns Cp, Cl, Cm (about x=0.25), and a coarse velocity field for smoke.
 */
import type {
  FlowField,
  FlowProfile,
  PanelSolution,
  Point2,
  SolverOutput,
  TunnelConditions,
} from "./types";
import { profilePolyline, rotatePolyline } from "./geometry";

type Panel = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  mx: number;
  my: number;
  len: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
};

function buildPanels(pts: Point2[]): Panel[] {
  const panels: Panel[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1e-9;
    const tx = dx / len;
    const ty = dy / len;
    // Outward normal for CCW contour (body to the left when walking TE→upper→LE→lower→TE)
    const nx = ty;
    const ny = -tx;
    panels.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
      len,
      nx,
      ny,
      tx,
      ty,
    });
  }
  return panels;
}

/** Ensure polygon is roughly CCW (positive area). */
function ensureCcw(pts: Point2[]): Point2[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  if (area < 0) return pts.slice().reverse();
  return pts;
}

/**
 * Velocity at (px,py) due to unit-strength vortex panel from (x1,y1)-(x2,y2).
 * Analytical 2D vortex-panel influence (Anderson / Katz & Plotkin style).
 */
function vortexPanelInfluence(
  px: number,
  py: number,
  p: Panel,
): { u: number; v: number } {
  const dx1 = px - p.x1;
  const dy1 = py - p.y1;
  const dx2 = px - p.x2;
  const dy2 = py - p.y2;
  const r1sq = dx1 * dx1 + dy1 * dy1;
  const r2sq = dx2 * dx2 + dy2 * dy2;
  if (r1sq < 1e-16 || r2sq < 1e-16) return { u: 0, v: 0 };

  const cross = dx1 * dy2 - dy1 * dx2;
  const dot = dx1 * dx2 + dy1 * dy2;
  let theta = Math.atan2(cross, dot);
  // keep theta in (-pi, pi]
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta <= -Math.PI) theta += 2 * Math.PI;

  const logTerm = 0.5 * Math.log(r2sq / r1sq);
  // Local panel coords: t along panel, n normal
  const ut = (1 / (2 * Math.PI)) * theta;
  const un = (1 / (2 * Math.PI)) * logTerm;
  // Rotate local (t,n) → global
  return {
    u: ut * p.tx + un * p.nx,
    v: ut * p.ty + un * p.ny,
  };
}

function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  // Augment
  const M = A.map((row, i) => row.slice().concat(b[i]!));
  for (let col = 0; col < n; col++) {
    // Pivot
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r]![col]!) > Math.abs(M[piv]![col]!)) piv = r;
    }
    if (Math.abs(M[piv]![col]!) < 1e-14) continue;
    if (piv !== col) {
      const tmp = M[col]!;
      M[col] = M[piv]!;
      M[piv] = tmp;
    }
    const div = M[col]![col]!;
    for (let c = col; c <= n; c++) M[col]![c]! /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r]![col]!;
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r]![c]! -= f * M[col]![c]!;
    }
  }
  return M.map((row) => row[n]!);
}

function sampleField(
  panels: Panel[],
  gamma: number[],
  alphaRad: number,
  surface: Point2[],
): FlowField {
  // Bounding box expanded around body
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const p of surface) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const gx = maxX - minX || 1;
  const gy = maxY - minY || 1;
  const xmin = minX - 0.8 * gx;
  const xmax = maxX + 1.4 * gx;
  const ymin = minY - 0.9 * gy;
  const ymax = maxY + 0.9 * gy;
  const nx = 72;
  const ny = 48;
  const u = new Float32Array(nx * ny);
  const v = new Float32Array(nx * ny);
  const cosA = Math.cos(alphaRad);
  const sinA = Math.sin(alphaRad);

  // Simple point-in-polygon (ray cast) to zero inside body
  const inside = (x: number, y: number) => {
    let odd = false;
    for (let i = 0, j = surface.length - 1; i < surface.length; j = i++) {
      const pi = surface[i]!;
      const pj = surface[j]!;
      if (pi.y > y !== pj.y > y && x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y + 1e-16) + pi.x) {
        odd = !odd;
      }
    }
    return odd;
  };

  for (let j = 0; j < ny; j++) {
    const y = ymin + ((ymax - ymin) * (j + 0.5)) / ny;
    for (let i = 0; i < nx; i++) {
      const x = xmin + ((xmax - xmin) * (i + 0.5)) / nx;
      const idx = j * nx + i;
      if (inside(x, y)) {
        u[idx] = 0;
        v[idx] = 0;
        continue;
      }
      let uu = cosA;
      let vv = sinA;
      for (let p = 0; p < panels.length; p++) {
        const infl = vortexPanelInfluence(x, y, panels[p]!);
        uu += gamma[p]! * infl.u;
        vv += gamma[p]! * infl.v;
      }
      u[idx] = uu;
      v[idx] = vv;
    }
  }
  return { nx, ny, xmin, xmax, ymin, ymax, u, v };
}

export function solveFlow(
  profile: FlowProfile,
  conditions: TunnelConditions,
): SolverOutput {
  const t0 =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  let pts = profilePolyline(profile);
  // Closed loop for panels
  if (
    pts.length > 2 &&
    (pts[0]!.x !== pts[pts.length - 1]!.x ||
      pts[0]!.y !== pts[pts.length - 1]!.y)
  ) {
    pts = pts.concat([pts[0]!]);
  }
  pts = ensureCcw(pts);

  const pivot =
    profile.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined;
  const surface = rotatePolyline(pts, conditions.alphaDeg, pivot);
  // Drop duplicate close point for panel build uniqueness
  const body = surface.slice(0, -1);
  const panels = buildPanels(body);
  const n = panels.length;
  const alphaRad = (conditions.alphaDeg * Math.PI) / 180;
  const cosA = Math.cos(alphaRad);
  const sinA = Math.sin(alphaRad);

  // A * gamma = rhs  (normal velocity cancel freestream)
  const A: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const rhs = new Array<number>(n).fill(0);

  for (let i = 0; i < n; i++) {
    const col = panels[i]!;
    // Freestream normal component
    rhs[i] = -(cosA * col.nx + sinA * col.ny);
    for (let j = 0; j < n; j++) {
      if (i === j) {
        // Self-induced normal velocity for constant vortex panel ≈ 0;
        // use small diagonal for stability
        A[i]![j] = 0.5;
      } else {
        const infl = vortexPanelInfluence(col.mx, col.my, panels[j]!);
        A[i]![j] = infl.u * col.nx + infl.v * col.ny;
      }
    }
  }

  // Kutta: gamma[0] + gamma[n-1] = 0 (replace last equation for airfoil-like)
  if (profile.kind === "airfoil" || profile.kind === "custom") {
    const last = n - 1;
    for (let j = 0; j < n; j++) A[last]![j] = 0;
    A[last]![0] = 1;
    A[last]![last] = 1;
    rhs[last] = 0;
  } else {
    // Closed body: total circulation free but enforce sum gamma * len = net Gamma
    // Use sum of vortex strengths = 0 as a regularizer on last row
    const last = n - 1;
    for (let j = 0; j < n; j++) A[last]![j] = panels[j]!.len;
    rhs[last] = 0;
  }

  const gamma = solveLinear(A, rhs);

  // Surface speed and Cp
  const cp: number[] = [];
  const speedRatio: number[] = [];
  const midpoints: Point2[] = [];
  let cl = 0;
  let cm = 0;
  const xRef = 0.25;

  for (let i = 0; i < n; i++) {
    const col = panels[i]!;
    midpoints.push({ x: col.mx, y: col.my });
    let ut = cosA * col.tx + sinA * col.ty;
    for (let j = 0; j < n; j++) {
      if (i === j) {
        // tangential jump: ± gamma/2
        ut += 0.5 * gamma[i]!;
      } else {
        const infl = vortexPanelInfluence(col.mx, col.my, panels[j]!);
        ut += gamma[j]! * (infl.u * col.tx + infl.v * col.ty);
      }
    }
    const vRel = ut; // already V/U∞ in freestream-normalized units
    speedRatio.push(vRel);
    const cpi = 1 - vRel * vRel;
    cp.push(cpi);
    // Pressure force contribution (outward normal, so force on body is -Cp n ds)
    const dFx = -cpi * col.nx * col.len;
    const dFy = -cpi * col.ny * col.len;
    // Lift is force perpendicular to freestream
    cl += dFy * cosA - dFx * sinA;
    // Pitching moment about (xRef, 0) — body axes approx
    const rx = col.mx - xRef;
    const ry = col.my;
    cm += rx * dFy - ry * dFx;
  }

  // Crude viscous Cd proxy from adverse Cp recovery (educational only)
  let cdEstimate = 0.008 + 0.02 * Math.min(1, Math.abs(conditions.alphaDeg) / 15);
  let separated = false;
  for (let i = 1; i < cp.length; i++) {
    if (cp[i]! - cp[i - 1]! > 0.35 && speedRatio[i]! < 0.4) {
      separated = true;
      cdEstimate += 0.04;
      break;
    }
  }
  if (profile.kind === "cylinder" || profile.kind === "bluff") {
    cdEstimate = 0.8;
    separated = true;
  }

  const field = sampleField(panels, gamma, alphaRad, body);

  const panel: PanelSolution = {
    cl,
    cm,
    cdEstimate,
    cp,
    midpoints,
    speedRatio,
    separated,
    assumptions: [
      "2D steady incompressible flow",
      "Inviscid vortex-panel core; Cd is a rough educational estimate only",
      "Not valid deep into stall or fully separated 3D wakes",
      profile.kind === "airfoil"
        ? "Kutta condition applied at the trailing edge"
        : "Closed-body circulation constraint applied",
    ],
  };

  const t1 =
    typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    profileId: profile.id,
    conditions: { ...conditions },
    panel,
    field,
    surface: body,
    elapsedMs: t1 - t0,
  };
}
