import type { FlowKind, Point2, SolverOutput } from "./types";
import { reynolds } from "./types";

/** Display time: chords of travel per second for each unit of freestream speed per chord of length. */
export const DISPLAY_TIME_SCALE = 0.014;

/**
 * The flow around a body on a cell-centred grid, in chord units (chord = 1).
 * U and V are velocities in units of the freestream speed. Cell (i, j) is centred at
 * (x0 + (i + 0.5) dx, y0 + (j + 0.5) dy).
 */
export type FlowFrame = {
  nx: number;
  ny: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  U: Float32Array;
  V: Float32Array;
  inside: Uint8Array;
  body: Point2[];
  normals: Point2[];
  delta: Float32Array;
  xTE: number;
  yTE: number;
  bTE: number;
  deltaTE: { upper: number; lower: number };
  cd: number;
  re: number;
  speed: number;
  alphaDeg: number;
  separated: boolean;
};

/** Scratch output of sampleFrame: [u, v]. */
export const SAMPLE = new Float64Array(2);

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Boundary-layer thickness in chord units. Laminar flat-plate growth (δ = 5x/√Re_x) is blended into the
 * turbulent 1/7-power law (δ = 0.37x/Re_x^0.2) between Re_x = 2e5 and 8e5.
 * s = distance from the leading edge, ue = local edge speed (freestream units), re = freestream Reynolds number.
 */
export function blThickness(s: number, ue: number, re: number): number {
  const x = Math.max(s, 1e-4);
  const rex = Math.max(re * Math.max(Math.abs(ue), 0.05) * x, 1);
  const lam = (5 * x) / Math.sqrt(rex);
  const tur = (0.37 * x) / Math.pow(rex, 0.2);
  const w = smoothstep(2e5, 8e5, rex);
  return clamp((1 - w) * lam + w * tur, 0.002, 0.25);
}

/** Cubic velocity profile across the boundary layer, f(η) = 2η − 2η³ + η⁴ with η = distance / δ. */
export function blProfile(d: number, delta: number): number {
  if (delta <= 0) return 1;
  const eta = d / delta;
  if (eta >= 1) return 1;
  if (eta <= 0) return 0;
  return 2 * eta - 2 * eta * eta * eta + eta * eta * eta * eta;
}

/**
 * Wake velocity deficit (fraction of freestream) at distance s behind the trailing edge.
 * Gaussian profile with half-width b(s) = bTE + 0.35√s. The deficit integrates to cd/2 across the wake,
 * so the wake carries the momentum loss that the drag estimate gives.
 */
export function wakeDeficit(s: number, y: number, yc: number, cd: number, bTE: number): number {
  if (s <= 0) return 0;
  const b = Math.max(bTE, 0.01) + 0.35 * Math.sqrt(s);
  const amp = Math.min(0.8, cd / (2 * Math.sqrt(Math.PI) * b));
  const eta = (y - yc) / b;
  return amp * Math.exp(-eta * eta);
}

/** Lamb–Oseen vortex velocity; positive circulation turns counter-clockwise. */
export function lambOseen(x: number, y: number, xv: number, yv: number, gamma: number, rc: number): [number, number] {
  const dx = x - xv;
  const dy = y - yv;
  const r2 = dx * dx + dy * dy;
  if (r2 < 1e-8) return [0, 0];
  const f = (gamma / (2 * Math.PI * r2)) * (1 - Math.exp(-r2 / (rc * rc)));
  return [-f * dy, f * dx];
}

function pointInPoly(x: number, y: number, poly: Point2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? clamp(((px - ax) * vx + (py - ay) * vy) / len2, 0, 1) : 0;
  const dx = ax + t * vx - px;
  const dy = ay + t * vy - py;
  return dx * dx + dy * dy;
}

/**
 * Builds the frame from a solver result. The inviscid panel field is modified by the boundary layer
 * (velocity reduced inside δ), the wake (deficit fixed by the drag), and, when the flow separates on an
 * airfoil, a clockwise or counter-clockwise separation vortex on the separated side.
 */
export function buildFlowModel(solution: SolverOutput, kind: FlowKind): FlowFrame {
  const f = solution.field;
  const nx = f.nx;
  const ny = f.ny;
  const dx = (f.xmax - f.xmin) / nx;
  const dy = (f.ymax - f.ymin) / ny;
  const x0 = f.xmin;
  const y0 = f.ymin;
  const body = solution.panel.midpoints;
  const n = body.length;
  const cond = solution.conditions;
  const re = reynolds(cond);
  const alphaDeg = cond.alphaDeg;
  const cd = solution.panel.cdEstimate;
  const speed = (cond.freestreamMs / Math.max(cond.chordM, 1e-6)) * DISPLAY_TIME_SCALE;

  // Outward normals of the body polygon (the contour runs counter-clockwise, so the outside is on the right).
  const normals: Point2[] = [];
  for (let k = 0; k < n; k++) {
    const a = body[k]!;
    const b = body[(k + 1) % n]!;
    const tx = b.x - a.x;
    const ty = b.y - a.y;
    const L = Math.hypot(tx, ty) || 1;
    normals.push({ x: ty / L, y: -tx / L });
  }

  let iLE = 0;
  let iTE = 0;
  for (let k = 1; k < n; k++) {
    if (body[k]!.x < body[iLE]!.x) iLE = k;
    if (body[k]!.x > body[iTE]!.x) iTE = k;
  }

  // Arc length from the leading edge along each surface (upper surface runs TE → LE, lower LE → TE).
  const segLen = (i: number) => {
    const a = body[i]!;
    const b = body[(i + 1) % n]!;
    return Math.hypot(b.x - a.x, b.y - a.y);
  };
  const sArc = new Float64Array(n);
  for (let k = 0; k <= iLE; k++) {
    let acc = 0;
    for (let i = k; i < iLE; i++) acc += segLen(i);
    sArc[k] = acc;
  }
  for (let k = iLE + 1; k < n; k++) {
    let acc = 0;
    for (let i = iLE; i < k; i++) acc += segLen(i);
    sArc[k] = acc;
  }
  const delta = new Float32Array(n);
  for (let k = 0; k < n; k++) delta[k] = blThickness(sArc[k] ?? 0, solution.panel.speedRatio[k] ?? 1, re);
  const deltaTE = { upper: delta[0] ?? 0, lower: delta[n - 1] ?? 0 };
  const te = body[iTE]!;
  const bTE = 0.5 * (deltaTE.upper + deltaTE.lower);

  const sign = alphaDeg >= 0 ? 1 : -1;
  const exceed = clamp((Math.abs(alphaDeg) - 14) / 6, 0, 1);
  const sepOn = solution.panel.separated && kind === "airfoil" && exceed > 0;
  const gammaV = -sign * 0.2 * exceed;
  const xv = 0.6;
  const yv = sign * (0.09 + 0.03 * exceed);
  const rc = 0.09;

  const N = nx * ny;
  const U = new Float32Array(N);
  const V = new Float32Array(N);
  U.set(f.u);
  V.set(f.v);
  const inside = new Uint8Array(N);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * dx;
      const y = y0 + (j + 0.5) * dy;
      const idx = j * nx + i;
      if (pointInPoly(x, y, body)) {
        inside[idx] = 1;
        U[idx] = 0;
        V[idx] = 0;
        continue;
      }
      let best = Infinity;
      let bk = 0;
      for (let k = 0; k < n; k++) {
        const a = body[k]!;
        const b = body[(k + 1) % n]!;
        const d2 = segDist2(x, y, a.x, a.y, b.x, b.y);
        if (d2 < best) {
          best = d2;
          bk = k;
        }
      }
      const pr = blProfile(Math.sqrt(best), delta[bk] ?? 0);
      let u = (U[idx] ?? 0) * pr;
      let v = (V[idx] ?? 0) * pr;
      if (x > te.x) u *= 1 - wakeDeficit(x - te.x, y, te.y, cd, bTE);
      if (sepOn) {
        const [du, dv] = lambOseen(x, y, xv, yv, gammaV, rc);
        u += du;
        v += dv;
      }
      U[idx] = u;
      V[idx] = v;
    }
  }

  return {
    nx, ny, x0, y0, dx, dy, U, V, inside, body, normals, delta,
    xTE: te.x, yTE: te.y, bTE, deltaTE, cd, re, speed, alphaDeg,
    separated: solution.panel.separated,
  };
}

/** Bilinear velocity at (x, y), written to SAMPLE. */
export function sampleFrame(f: FlowFrame, x: number, y: number): void {
  const fi = clamp((x - f.x0) / f.dx - 0.5, 0, f.nx - 1);
  const fj = clamp((y - f.y0) / f.dy - 0.5, 0, f.ny - 1);
  const i0 = Math.floor(fi);
  const j0 = Math.floor(fj);
  const i1 = Math.min(i0 + 1, f.nx - 1);
  const j1 = Math.min(j0 + 1, f.ny - 1);
  const ax = fi - i0;
  const ay = fj - j0;
  const a = j0 * f.nx + i0;
  const b = j0 * f.nx + i1;
  const c = j1 * f.nx + i0;
  const d = j1 * f.nx + i1;
  const w00 = (1 - ax) * (1 - ay);
  const w10 = ax * (1 - ay);
  const w01 = (1 - ax) * ay;
  const w11 = ax * ay;
  SAMPLE[0] = w00 * (f.U[a] ?? 0) + w10 * (f.U[b] ?? 0) + w01 * (f.U[c] ?? 0) + w11 * (f.U[d] ?? 0);
  SAMPLE[1] = w00 * (f.V[a] ?? 0) + w10 * (f.V[b] ?? 0) + w01 * (f.V[c] ?? 0) + w11 * (f.V[d] ?? 0);
}

/** True when (x, y) falls inside the body (nearest cell). */
export function insideAt(f: FlowFrame, x: number, y: number): boolean {
  const i = clamp(Math.floor((x - f.x0) / f.dx), 0, f.nx - 1);
  const j = clamp(Math.floor((y - f.y0) / f.dy), 0, f.ny - 1);
  return f.inside[j * f.nx + i] === 1;
}

export function copyFrame(f: FlowFrame): FlowFrame {
  return {
    ...f,
    U: f.U.slice(),
    V: f.V.slice(),
    inside: f.inside.slice(),
    body: f.body.map((p) => ({ ...p })),
    normals: f.normals.map((p) => ({ ...p })),
    delta: f.delta.slice(),
    deltaTE: { ...f.deltaTE },
  };
}

export function createBlendBuffer(f: FlowFrame): FlowFrame {
  return copyFrame(f);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Blends two frames of the same grid into `out` (t = 0 gives a, t = 1 gives b). Used so that a new run
 * morphs the air and the airfoil from the previous run instead of jumping.
 */
export function blendInto(a: FlowFrame, b: FlowFrame, t: number, out: FlowFrame): FlowFrame {
  const N = Math.min(a.U.length, b.U.length, out.U.length);
  for (let i = 0; i < N; i++) {
    const ua = a.U[i] ?? 0;
    const va = a.V[i] ?? 0;
    out.U[i] = lerp(ua, b.U[i] ?? 0, t);
    out.V[i] = lerp(va, b.V[i] ?? 0, t);
  }
  out.inside.set(t < 0.5 ? a.inside : b.inside);
  const same = a.body.length === b.body.length && a.delta.length === b.delta.length;
  out.body = same
    ? a.body.map((p, k) => ({ x: lerp(p.x, b.body[k]!.x, t), y: lerp(p.y, b.body[k]!.y, t) }))
    : b.body.map((p) => ({ ...p }));
  out.normals = same
    ? a.normals.map((p, k) => ({ x: lerp(p.x, b.normals[k]!.x, t), y: lerp(p.y, b.normals[k]!.y, t) }))
    : b.normals.map((p) => ({ ...p }));
  out.delta = same ? Float32Array.from(a.delta, (d, k) => lerp(d, b.delta[k] ?? 0, t)) : b.delta.slice();
  out.xTE = lerp(a.xTE, b.xTE, t);
  out.yTE = lerp(a.yTE, b.yTE, t);
  out.bTE = lerp(a.bTE, b.bTE, t);
  out.deltaTE = { upper: lerp(a.deltaTE.upper, b.deltaTE.upper, t), lower: lerp(a.deltaTE.lower, b.deltaTE.lower, t) };
  out.cd = lerp(a.cd, b.cd, t);
  out.re = lerp(a.re, b.re, t);
  out.speed = lerp(a.speed, b.speed, t);
  out.alphaDeg = lerp(a.alphaDeg, b.alphaDeg, t);
  out.separated = t < 0.5 ? a.separated : b.separated;
  return out;
}
