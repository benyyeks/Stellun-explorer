/**
 * STELLUN 2D aerodynamics core (incompressible, inviscid panel model + boundary-layer drag estimate).
 *
 * Method: constant-strength vortex panels on the contour (stream-function condition: ψ constant on the body),
 *   with the Kutta condition for airfoils and zero net circulation for closed bodies.
 *   Surface speed (units of freestream)  q_i   = γ_i
 *   Pressure coefficient                 Cp_i  = 1 − q_i²
 *   Lift from circulation                CL    = −2 Σ γ_j ℓ_j / c          (Kutta–Joukowski)
 *   Lift from pressure (cross-check)     CL    = Σ Cp_j Δx_j / c           (CCW contour)
 *   Moment about c/4                     Cm    = −Σ Cp_j [(x_j − ¼)Δx_j + y_j Δy_j]   (CCW contour)
 * Geometry: profiles are normalised to unit chord with the leading edge at x = 0. The freestream is +x.
 * A positive angle of attack pitches the leading edge UP (the contour is rotated by −α about c/4).
 * Limits: the inviscid model does not predict stall. The separation flag is a heuristic.
 * Drag: integral boundary layer with Squire–Young at the trailing edge, plus a separation term (approximate).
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
import { separationPressureCd, squireYoungCd } from "./boundary-layer";

type Panel = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  mx: number; // control point (midpoint)
  my: number;
  tx: number; // unit tangent, in contour (CCW) direction
  ty: number;
  nx: number; // unit normal (left of tangent)
  ny: number;
  len: number;
};

/** Removes a repeated closing point, so the contour is an open list of nodes. */
export function openPoly(points: Point2[]): Point2[] {
  if (points.length > 1) {
    const a = points[0]!;
    const b = points[points.length - 1]!;
    if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-9) return points.slice(0, -1);
  }
  return points.slice();
}

/**
 * Puts the contour in counter-clockwise (Selig) order, starting at the upper trailing edge.
 * The Kutta condition and the lift sign depend on this order (research document, section 2 of the conventions).
 */
export function orientCcw(points: Point2[]): Point2[] {
  let area2 = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    area2 += a.x * b.y - b.x * a.y;
  }
  return area2 < 0 ? points.slice().reverse() : points.slice();
}

/** Normalises to unit chord with the leading edge at x = 0 (the importer already does this for .dat files). */
export function normaliseChord(points: Point2[]): Point2[] {
  let minX = Infinity;
  let maxX = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
  }
  const c = maxX - minX;
  if (!(c > 1e-9)) return points.slice();
  return points.map((p) => ({ x: (p.x - minX) / c, y: p.y / c }));
}

/** Builds the panels on an open contour (node i to node i+1, the last panel closes the loop). */
export function buildPanels(nodes: Point2[]): Panel[] {
  const n = nodes.length;
  const out: Panel[] = [];
  for (let i = 0; i < n; i++) {
    const a = nodes[i]!;
    const b = nodes[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-12) continue;
    const tx = dx / len;
    const ty = dy / len;
    out.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
      tx,
      ty,
      nx: -ty,
      ny: tx,
      len,
    });
  }
  return out;
}

/** Point-in-polygon (ray casting), used to blank the inside of the body in the field. */
function pointInPoly(x: number, y: number, poly: Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Above this many nodes the contour is resampled: the solve cost grows with the cube of the count. */
const MAX_PANELS = 180;

export function limitPanels(nodes: Point2[]): Point2[] {
  if (nodes.length <= MAX_PANELS) return nodes;
  const loop = openPoly(nodes);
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

/**
 * Velocity induced at (px, py) by a panel carrying unit strength (CCW point-vortex sheet), global frame.
 * Local frame: x along the panel from its start, y along the normal. For a sheet on [0, ℓ]:
 *   u_local = (φ₁ − φ₂) / 2π        tangential, φ₁ = atan2(y, x), φ₂ = atan2(y, x − ℓ)
 *   v_local = ln(r₁² / r₂²) / 4π    normal
 */
export function panelInfluence(px: number, py: number, p: Panel): { u: number; v: number } {
  const dxp = px - p.x1;
  const dyp = py - p.y1;
  const xl = dxp * p.tx + dyp * p.ty;
  const yl = dxp * p.nx + dyp * p.ny;
  const r1s = xl * xl + yl * yl + 1e-14;
  const r2s = (xl - p.len) * (xl - p.len) + yl * yl + 1e-14;
  const phi1 = Math.atan2(yl, xl);
  const phi2 = Math.atan2(yl, xl - p.len);
  const ul = (phi1 - phi2) / (2 * Math.PI);
  const vl = Math.log(r1s / r2s) / (4 * Math.PI);
  return { u: ul * p.tx + vl * p.nx, v: ul * p.ty + vl * p.ny };
}

/**
 * Stream function of a unit-strength panel (ψ with u = ∂ψ/∂y, v = −∂ψ/∂x), local frame as above.
 *   ψ = −(1/4π) [F(x) − F(x − ℓ)],   F(w) = w ln(w² + y²) − 2w + 2y·atan(w/y)
 * The vortex-panel boundary condition is that ψ is constant on the body (not zero normal velocity,
 * which is the source-panel condition).
 */
export function panelPsi(px: number, py: number, p: Panel): number {
  const dxp = px - p.x1;
  const dyp = py - p.y1;
  const xl = dxp * p.tx + dyp * p.ty;
  const yl = dxp * p.nx + dyp * p.ny;
  const F = (w: number): number => {
    const d = w * w + yl * yl + 1e-14;
    return w * Math.log(d) - 2 * w + (Math.abs(yl) > 1e-12 ? 2 * yl * Math.atan(w / yl) : 0);
  };
  return -(F(xl) - F(xl - p.len)) / (4 * Math.PI);
}

/** Gaussian elimination with partial pivoting. */
export function solveLinear(M: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const A: number[][] = M.map((row, i) => [...row, rhs[i] ?? 0]);
  for (let k = 0; k < n; k++) {
    let piv = k;
    for (let r = k + 1; r < n; r++) {
      if (Math.abs(A[r]![k]!) > Math.abs(A[piv]![k]!)) piv = r;
    }
    const tmp = A[k]!;
    A[k] = A[piv]!;
    A[piv] = tmp;
    const rowK = A[k]!;
    const pivot = rowK[k]!;
    if (Math.abs(pivot) < 1e-14) continue;
    for (let r = k + 1; r < n; r++) {
      const rowR = A[r]!;
      const f = rowR[k]! / pivot;
      if (f === 0) continue;
      for (let c = k; c <= n; c++) rowR[c] = rowR[c]! - f * rowK[c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    const row = A[i]!;
    let s = row[n]!;
    for (let c = i + 1; c < n; c++) s -= row[c]! * x[c]!;
    const d = row[i]!;
    x[i] = Math.abs(d) < 1e-14 ? 0 : s / d;
  }
  return x;
}

/**
 * Solves for the panel strengths γ and the body stream-function value C.
 *   Each control point:  Σ_j γ_j ψ_ij − C = −ψ∞_i,   ψ∞ = y  (freestream (1, 0))
 * The last equation is:
 *   airfoils:       Kutta condition  γ_upper,TE + γ_lower,TE = 0   (panel 0 starts and panel n−1 ends at the trailing edge)
 *   closed bodies:  zero net circulation  Σ γ_j ℓ_j = 0
 * The surface speed of a vortex panel is γ (the jump in tangential velocity, with zero speed inside the body).
 */
export function solveCirculation(panels: Panel[], kutta: boolean): number[] {
  const n = panels.length;
  const N = n + 1;
  const M: number[][] = [];
  const rhs: number[] = [];
  for (let i = 0; i < n; i++) {
    const pi = panels[i]!;
    const row = new Array<number>(N).fill(0);
    for (let j = 0; j < n; j++) row[j] = panelPsi(pi.mx, pi.my, panels[j]!);
    row[n] = -1;
    M.push(row);
    rhs.push(-pi.my);
  }
  const last = new Array<number>(N).fill(0);
  if (kutta) {
    last[0] = 1;
    last[n - 1] = 1;
  } else {
    for (let j = 0; j < n; j++) last[j] = panels[j]!.len;
  }
  M.push(last);
  rhs.push(0);
  return solveLinear(M, rhs).slice(0, n);
}

/** Lift and moment from the solution: circulation lift, pressure-integral lift, and Cm about c/4. */
export function forcesFromGamma(panels: Panel[], gamma: number[]): {
  clCirc: number;
  clPressure: number;
  cm: number;
  cp: number[];
} {
  let gammaCirc = 0;
  for (let j = 0; j < panels.length; j++) gammaCirc += gamma[j]! * panels[j]!.len;
  const cp = gamma.map((g) => 1 - g * g);
  let clPressure = 0;
  let cm = 0;
  for (let j = 0; j < panels.length; j++) {
    const p = panels[j]!;
    const dx = p.x2 - p.x1;
    const dy = p.y2 - p.y1;
    clPressure += cp[j]! * dx;
    cm += -cp[j]! * ((p.mx - 0.25) * dx + p.my * dy);
  }
  return { clCirc: -2 * gammaCirc, clPressure, cm, cp };
}

/** Reference zero-lift angle for the NACA 4-digit codes (documented values; reported, not used in the solve). */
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

/** Display domain for the flow field, in chord units. The tunnel view and the smoke use the same bounds. */
export const FIELD_BOUNDS = { xmin: -1.2, xmax: 2.6, ymin: -1.48, ymax: 1.48 };
const FIELD_NX = 160;
const FIELD_NY = 90;

function emptyField(): FlowField {
  return { nx: 0, ny: 0, xmin: FIELD_BOUNDS.xmin, xmax: FIELD_BOUNDS.xmax, ymin: FIELD_BOUNDS.ymin, ymax: FIELD_BOUNDS.ymax, u: new Float32Array(0), v: new Float32Array(0) };
}

/** Velocity on the display grid: u = 1 + Σ γ_j u_j, v = Σ γ_j v_j, zero inside the body. */
function sampleField(panels: Panel[], gamma: number[], surface: Point2[]): FlowField {
  const { xmin, xmax, ymin, ymax } = FIELD_BOUNDS;
  const nx = FIELD_NX;
  const ny = FIELD_NY;
  const u = new Float32Array(nx * ny);
  const v = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = ymin + ((ymax - ymin) * (j + 0.5)) / ny;
    for (let i = 0; i < nx; i++) {
      const x = xmin + ((xmax - xmin) * (i + 0.5)) / nx;
      const idx = j * nx + i;
      if (pointInPoly(x, y, surface)) { u[idx] = 0; v[idx] = 0; continue; }
      let uu = 1;
      let vv = 0;
      for (let k = 0; k < panels.length; k++) {
        const g = gamma[k] ?? 0;
        if (g === 0) continue;
        const inf = panelInfluence(x, y, panels[k]!);
        uu += g * inf.u;
        vv += g * inf.v;
      }
      u[idx] = uu;
      v[idx] = vv;
    }
  }
  return { nx, ny, xmin, xmax, ymin, ymax, u, v };
}

/** Full solve. Same output shape as before, so the workspace, canvas and smoke code are unchanged. */

/**
 * Soft stall model for section lift (educational).
 * Linear panel Cl is kept below the onset angle; above it Cl rolls off toward
 * a residual value so charts do not show Cl = 2.2 at 20°.
 * Onset ~12–15° depending on thickness (thicker stalls later slightly).
 */
export function applyStallModel(
  clLinear: number,
  alphaDeg: number,
  thickness = 0.12,
): { cl: number; separated: boolean; stallOnsetDeg: number } {
  const t = Math.max(0.06, Math.min(0.24, thickness));
  const onset = 11.5 + 20 * (t - 0.12); // ~11.5° at 12% thick
  const a = Math.abs(alphaDeg);
  const sign = clLinear >= 0 ? 1 : -1;
  if (a <= onset) {
    return { cl: clLinear, separated: false, stallOnsetDeg: onset };
  }
  // Cl at onset from linear slope estimate
  const slope = Math.abs(alphaDeg) > 1e-6 ? clLinear / alphaDeg : 0;
  const clOnset = slope * onset * (alphaDeg >= 0 ? 1 : -1);
  const over = a - onset;
  // Smooth cosine roll-off over ~10° past onset
  const span = 10;
  const w = Math.min(1, over / span);
  const roll = 0.5 * (1 + Math.cos(Math.PI * w)); // 1 → 0
  const residual = 0.35 * Math.abs(clOnset) * sign * (alphaDeg >= 0 ? 1 : -1);
  const cl = clOnset * roll + residual * (1 - roll);
  return { cl, separated: true, stallOnsetDeg: onset };
}

export function solveFlow(
  profile: FlowProfile,
  conditions: TunnelConditions,
  options: { withField?: boolean } = {},
): SolverOutput {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const isAirfoil = profile.kind === "airfoil" || profile.kind === "custom";
  const isBluff = profile.kind === "cylinder" || profile.kind === "bluff";
  const nodes = orientCcw(openPoly(normaliseChord(limitPanels(profilePolyline(profile)))));
  const pivot = profile.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined;
  const surface = rotatePolyline(nodes, conditions.alphaDeg, pivot);
  const panels = buildPanels(surface);
  const n = panels.length;
  const alphaDeg = conditions.alphaDeg;

  let gamma: number[] = new Array<number>(n).fill(0);
  let forces = { clCirc: 0, clPressure: 0, cm: 0, cp: new Array<number>(n).fill(0) };
  if (n >= 6) {
    gamma = solveCirculation(panels, isAirfoil);
    forces = forcesFromGamma(panels, gamma);
  }
  let cl = isAirfoil ? forces.clCirc : 0;
  const cm = isAirfoil ? forces.cm : 0;
  const cp = forces.cp;
  // Surface speed ratio ≈ |γ| for constant-strength vortex panels (V∞ = 1)
  const speedRatio = gamma.map((g) => Math.abs(g));
  const midpoints = panels.map((p) => ({ x: p.mx, y: p.my }));
  const code = String(profile.params["naca"] ?? "0012");
  const thickness = Number(profile.params["thickness"] ?? (parseInt(code.slice(2), 10) / 100) ?? 0.12) || 0.12;
  let separated = isBluff;
  if (isAirfoil) {
    const stalled = applyStallModel(cl, alphaDeg, thickness);
    cl = stalled.cl;
    separated = stalled.separated;
  }

  let cdEstimate = 0.01;
  let cdMethod = "fallback";
  if (isBluff) {
    cdEstimate = 1.05;
    cdMethod = "bluff-body reference Cd ≈ 1.05 (fixed, not computed)";
  } else {
    const sy = squireYoungCd(midpoints, speedRatio, conditions.chordM, conditions.freestreamMs, conditions.nu);
    const sep = separationPressureCd(speedRatio, alphaDeg, separated);
    cdEstimate = Math.max(0.004, Math.min(0.35, sy.cd + sep));
    cdMethod = sy.detail + (sep > 0.005 ? " + separation pressure" : "");
  }

  const field = options.withField === false ? emptyField() : sampleField(panels, gamma, surface);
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
    alphaL0Deg: isAirfoil ? nacaAlphaL0Deg(code) : 0,
    cdMethod,
    assumptions: [
      "Lift: constant-strength vortex panels with the Kutta condition; CL = −2Γ/c (Kutta–Joukowski)",
      "Pressure: Cp = 1 − (γ/V∞)²; the pressure integral is used as a cross-check",
      "Pitching moment: Cm about c/4 from the pressure distribution (CCW contour)",
      "Drag: integral boundary layer with Squire–Young at the trailing edge, plus separation term (approximate)",
      "Stall: soft roll-off applied above section onset (~12°); inviscid panels alone do not stall",
      "2D section only; compressibility and wall corrections are not included",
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

/** Diagnostics for tests and checks: both lift estimates and the moment, without the drag model. */
export function panelCheck(profile: FlowProfile, alphaDeg: number): {
  clCirc: number;
  clPressure: number;
  cm: number;
  gamma: number[];
  surface: Point2[];
} {
  const nodes = orientCcw(openPoly(normaliseChord(limitPanels(profilePolyline(profile)))));
  const pivot = profile.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined;
  const surface = rotatePolyline(nodes, alphaDeg, pivot);
  const panels = buildPanels(surface);
  const gamma = solveCirculation(panels, profile.kind === "airfoil" || profile.kind === "custom");
  const f = forcesFromGamma(panels, gamma);
  return { clCirc: f.clCirc, clPressure: f.clPressure, cm: f.cm, gamma, surface };
}
