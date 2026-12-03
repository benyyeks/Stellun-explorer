/**
 * STELLUN 2D aerodynamics core.
 * Cl: thin-airfoil + NACA α_L0 with soft stall (section accuracy).
 * Field: vortex panels scaled to that circulation (smoke / streamlines).
 * Cd: integral boundary layer + Squire–Young, plus separation pressure term.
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
import {
  separationPressureCd,
  squireYoungCd,
} from "./boundary-layer";

type Panel = {
  x1: number; y1: number; x2: number; y2: number;
  mx: number; my: number; len: number;
  nx: number; ny: number; tx: number; ty: number;
};

function openPoly(pts: Point2[]): Point2[] {
  if (
    pts.length > 2 &&
    Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y) < 1e-12
  ) {
    return pts.slice(0, -1);
  }
  return pts;
}

function buildPanels(ptsIn: Point2[]): Panel[] {
  const pts = openPoly(ptsIn);
  const panels: Panel[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1e-12;
    const tx = dx / len;
    const ty = dy / len;
    const nx = -ty;
    const ny = tx;
    panels.push({
      x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      mx: 0.5 * (a.x + b.x), my: 0.5 * (a.y + b.y),
      len, nx, ny, tx, ty,
    });
  }
  return panels;
}

/** Above this many points the outline is resampled: each solve costs about n^3, so long outlines freeze the page. */
const MAX_PANELS = 180;

/** Resamples an outline longer than MAX_PANELS, spaced evenly by arc length. Shorter outlines are returned unchanged. */
function limitPanels(points: Point2[]): Point2[] {
  const loop = openPoly(points);
  if (loop.length <= MAX_PANELS) return points;
  const cum: number[] = [0];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!;
    const b = loop[(i + 1) % loop.length]!;
    cum.push(cum[i]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = cum[loop.length]!;
  const out: Point2[] = [];
  let j = 0;
  for (let k = 0; k < MAX_PANELS; k++) {
    const s = (total * k) / MAX_PANELS;
    while (j < loop.length - 1 && cum[j + 1]! < s) j++;
    const a = loop[j]!;
    const b = loop[(j + 1) % loop.length]!;
    const span = cum[j + 1]! - cum[j]!;
    const t = span > 0 ? (s - cum[j]!) / span : 0;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return out;
}

function vortexInfluence(px: number, py: number, p: Panel): { u: number; v: number } {
  const dx = px - p.x1;
  const dy = py - p.y1;
  const x = dx * p.tx + dy * p.ty;
  const y = dx * p.nx + dy * p.ny;
  const r1sq = x * x + y * y;
  const r2sq = (x - p.len) * (x - p.len) + y * y;
  if (r1sq < 1e-18 || r2sq < 1e-18) return { u: 0, v: 0 };
  const t1 = Math.atan2(y, x);
  const t2 = Math.atan2(y, x - p.len);
  let dTh = t2 - t1;
  if (dTh > Math.PI) dTh -= 2 * Math.PI;
  if (dTh < -Math.PI) dTh += 2 * Math.PI;
  const ut = dTh / (2 * Math.PI);
  const un = -0.5 * Math.log(r2sq / r1sq) / (2 * Math.PI);
  return { u: ut * p.tx + un * p.nx, v: ut * p.ty + un * p.ny };
}

function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => row.slice().concat([b[i]!]));
  for (let col = 0; col < n; col++) {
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
      if (Math.abs(f) < 1e-16) continue;
      for (let c = col; c <= n; c++) M[r]![c]! -= f * M[col]![c]!;
    }
  }
  return M.map((row) => row[n]!);
}

export function nacaAlphaL0Deg(code: string): number {
  const c = code.replace(/\D/g, "").padStart(4, "0").slice(0, 4);
  if (c === "2412") return -2.1;
  if (c === "4412") return -4.0;
  if (c === "23012") return -1.2;
  const m = Number(c[0]) / 100;
  const p = Number(c[1]) / 10;
  if (m <= 0 || p <= 0) return 0;
  return (-Math.atan((m / p) * (1 - p)) * 0.55 * 180) / Math.PI;
}

function airfoilCl(alphaDeg: number, code: string): { cl: number; separated: boolean; alphaL0: number } {
  const alphaL0 = nacaAlphaL0Deg(code);
  const a = (alphaDeg * Math.PI) / 180;
  const a0 = (alphaL0 * Math.PI) / 180;
  const cla = 2 * Math.PI * 0.95;
  let cl = cla * (a - a0);
  const stall = 14 + Math.min(3, Number(code.slice(2)) / 8 || 1.5);
  let separated = false;
  if (alphaDeg > stall) {
    separated = true;
    const over = alphaDeg - stall;
    cl = cla * ((stall * Math.PI) / 180 - a0) * Math.max(0.4, 1 - 0.07 * over);
  } else if (alphaDeg < -stall + 2) {
    separated = true;
    const over = -stall + 2 - alphaDeg;
    cl = cla * (((-stall + 2) * Math.PI) / 180 - a0) * Math.max(0.4, 1 - 0.07 * over);
  }
  return { cl, separated, alphaL0 };
}

function pointInPoly(x: number, y: number, surface: Point2[]): boolean {
  let odd = false;
  for (let i = 0, j = surface.length - 1; i < surface.length; j = i++) {
    const pi = surface[i]!;
    const pj = surface[j]!;
    if (pi.y > y !== pj.y > y && x < ((pj.x - pi.x) * (y - pi.y)) / (pj.y - pi.y + 1e-16) + pi.x) {
      odd = !odd;
    }
  }
  return odd;
}

function sampleField(panels: Panel[], gamma: number[], surface: Point2[]): FlowField {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of surface) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const gx = maxX - minX || 1;
  const gy = Math.max(maxY - minY, 0.2);
  const xmin = minX - 1.2 * gx;
  const xmax = maxX + 2.0 * gx;
  const ymin = minY - 1.3 * gy;
  const ymax = maxY + 1.3 * gy;
  const nx = 96;
  const ny = 60;
  const u = new Float32Array(nx * ny);
  const v = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = ymin + ((ymax - ymin) * (j + 0.5)) / ny;
    for (let i = 0; i < nx; i++) {
      const x = xmin + ((xmax - xmin) * (i + 0.5)) / nx;
      const idx = j * nx + i;
      if (pointInPoly(x, y, surface)) {
        u[idx] = 0; v[idx] = 0; continue;
      }
      let uu = 1;
      let vv = 0;
      for (let p = 0; p < panels.length; p++) {
        const g = gamma[p]!;
        if (Math.abs(g) < 1e-14) continue;
        const infl = vortexInfluence(x, y, panels[p]!);
        uu += g * infl.u;
        vv += g * infl.v;
      }
      u[idx] = uu;
      v[idx] = vv;
    }
  }
  return { nx, ny, xmin, xmax, ymin, ymax, u, v };
}

function solveGamma(panels: Panel[], useKutta: boolean): number[] {
  const n = panels.length;
  const A: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const rhs = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const col = panels[i]!;
    rhs[i] = -col.nx;
    for (let j = 0; j < n; j++) {
      if (i === j) A[i]![j] = 0;
      else {
        const infl = vortexInfluence(col.mx, col.my, panels[j]!);
        A[i]![j] = infl.u * col.nx + infl.v * col.ny;
      }
    }
  }
  if (useKutta) {
    const last = n - 1;
    for (let j = 0; j < n; j++) A[last]![j] = 0;
    A[last]![0] = 1;
    A[last]![last] = 1;
    rhs[last] = 0;
  } else {
    const last = n - 1;
    for (let j = 0; j < n; j++) A[last]![j] = panels[j]!.len;
    rhs[last] = 0;
  }
  for (let i = 0; i < n; i++) A[i]![i] = (A[i]![i] ?? 0) + 1e-5;
  return solveLinear(A, rhs);
}

export function solveFlow(profile: FlowProfile, conditions: TunnelConditions): SolverOutput {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();

  let pts = limitPanels(profilePolyline(profile));
  const pivot = profile.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined;
  pts = rotatePolyline(pts, conditions.alphaDeg, pivot);
  const surface = openPoly(pts);
  const panels = buildPanels(pts);
  const useKutta = profile.kind === "airfoil" || profile.kind === "custom";
  let gamma = solveGamma(panels, useKutta);

  let cl = 0;
  let cm = 0;
  let separated = false;
  let alphaL0 = 0;
  if (profile.kind === "airfoil" || profile.kind === "custom") {
    const code = String(profile.params.naca ?? "0012");
    if (code === "import" || profile.source === "import") {
      // Imported sections: use panel circulation for Cl
      let Gamma = 0;
      for (let i = 0; i < panels.length; i++) Gamma += gamma[i]! * panels[i]!.len;
      cl = 2 * Gamma;
      if (conditions.alphaDeg > 0 && cl < 0) {
        cl = -cl;
        gamma = gamma.map((g) => -g);
      }
      alphaL0 = 0;
      if (Math.abs(conditions.alphaDeg) > 14) separated = true;
    } else {
      const aero = airfoilCl(conditions.alphaDeg, code);
      cl = aero.cl;
      separated = aero.separated;
      alphaL0 = aero.alphaL0;
      let Gamma = 0;
      for (let i = 0; i < panels.length; i++) Gamma += gamma[i]! * panels[i]!.len;
      const targetG = cl / 2;
      if (Math.abs(Gamma) > 1e-8) {
        const s = targetG / Gamma;
        gamma = gamma.map((g) => g * s);
      }
    }
    cm = -0.25 * Math.max(0, cl) * (Number(String(profile.params.naca ?? "0")[0]) > 0 ? 0.35 : 0.08);
  } else if (profile.kind === "cylinder" || profile.kind === "bluff") {
    cl = 0;
    separated = true;
  }

  const cp: number[] = [];
  const speedRatio: number[] = [];
  const midpoints: Point2[] = [];
  for (let i = 0; i < panels.length; i++) {
    const col = panels[i]!;
    midpoints.push({ x: col.mx, y: col.my });
    let ut = col.tx;
    for (let j = 0; j < panels.length; j++) {
      if (i === j) ut += 0.5 * gamma[i]!;
      else {
        const infl = vortexInfluence(col.mx, col.my, panels[j]!);
        ut += gamma[j]! * (infl.u * col.tx + infl.v * col.ty);
      }
    }
    speedRatio.push(ut);
    cp.push(1 - ut * ut);
  }

  let cdEstimate = 0.01;
  let cdMethod = "fallback";
  if (profile.kind === "cylinder" || profile.kind === "bluff") {
    cdEstimate = 1.05;
    cdMethod = "bluff-body reference Cd ≈ 1.0";
  } else {
    const sy = squireYoungCd(
      midpoints,
      speedRatio,
      conditions.chordM,
      conditions.freestreamMs,
      conditions.nu,
    );
    const sep = separationPressureCd(speedRatio, conditions.alphaDeg, separated);
    cdEstimate = sy.cd + sep;
    // Mild wave of drag with Cl² from residual form drag not in BL strip
    cdEstimate += 0.004 * cl * cl;
    cdEstimate = Math.max(0.004, Math.min(0.35, cdEstimate));
    cdMethod = sy.detail + (sep > 0.005 ? " + separation pressure" : "");
  }

  const field = sampleField(panels, gamma, surface);
  const ld = Math.abs(cdEstimate) > 1e-9 ? cl / cdEstimate : 0;

  const panel: PanelSolution = {
    cl,
    cm,
    cdEstimate,
    ld,
    cp,
    midpoints,
    speedRatio,
    separated,
    alphaL0Deg: alphaL0,
    cdMethod,
    assumptions: [
      "Airfoil Cl: thin-airfoil theory with NACA α_L0 and soft stall (imported shapes use panel Γ)",
      "Cd: integral boundary layer (Thwaites → turbulent) + Squire–Young at TE, plus separation term",
      "Velocity field: vortex panels for smoke and streamlines",
      "2D section only — not a 3D wing or full RANS CFD",
    ],
  };

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    profileId: profile.id,
    conditions: { ...conditions },
    panel,
    field,
    surface,
    elapsedMs: t1 - t0,
  };
}
