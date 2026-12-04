import { clamp, type FlowFrame } from "./flow-model";
import type { SmokeGrid } from "./smoke";

export type Box = { x0: number; x1: number; y0: number; y1: number };

/** Positions of the last HIST steps, so each particle can be drawn with a short trail. */
export const HIST = 7;

/** Particles keep this distance (chord units) from the body surface. */
export const WALL_CLEARANCE = 0.003;

export type Particles = {
  n: number;
  x: Float32Array;
  y: Float32Array;
  hx: Float32Array;
  hy: Float32Array;
  head: number;
  rng: () => number;
};

/** Small seeded random generator, so runs can be repeated exactly. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createParticles(n: number, box: Box, seed: number): Particles {
  const rng = mulberry32(seed);
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const hx = new Float32Array(n * HIST);
  const hy = new Float32Array(n * HIST);
  for (let p = 0; p < n; p++) {
    x[p] = box.x0 + rng() * (box.x1 - box.x0);
    y[p] = box.y0 + rng() * (box.y1 - box.y0);
    for (let h = 0; h < HIST; h++) {
      hx[h * n + p] = x[p] ?? 0;
      hy[h * n + p] = y[p] ?? 0;
    }
  }
  return { n, x, y, hx, hy, head: 0, rng };
}

/** Bilinear velocity on the smoke grid (this includes the wake motion), written to G. */
const G = new Float64Array(2);
function sampleGrid(g: SmokeGrid, x: number, y: number): void {
  const fi = clamp((x - g.x0) / g.dx - 0.5, 0, g.nx - 1);
  const fj = clamp((y - g.y0) / g.dy - 0.5, 0, g.ny - 1);
  const i0 = Math.floor(fi);
  const j0 = Math.floor(fj);
  const i1 = Math.min(i0 + 1, g.nx - 1);
  const j1 = Math.min(j0 + 1, g.ny - 1);
  const ax = fi - i0;
  const ay = fj - j0;
  const a = j0 * g.nx + i0;
  const b = j0 * g.nx + i1;
  const c = j1 * g.nx + i0;
  const d = j1 * g.nx + i1;
  const w00 = (1 - ax) * (1 - ay);
  const w10 = ax * (1 - ay);
  const w01 = (1 - ax) * ay;
  const w11 = ax * ay;
  G[0] = w00 * (g.U[a] ?? 0) + w10 * (g.U[b] ?? 0) + w01 * (g.U[c] ?? 0) + w11 * (g.U[d] ?? 0);
  G[1] = w00 * (g.V[a] ?? 0) + w10 * (g.V[b] ?? 0) + w01 * (g.V[c] ?? 0) + w11 * (g.V[d] ?? 0);
}

/** Signed wall distance and unit outward normal at (x, y), written to W: [distance, nx, ny]. */
const W = new Float64Array(3);
function sampleWall(f: FlowFrame, x: number, y: number): void {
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
  const dist = w00 * (f.wallDist[a] ?? 0) + w10 * (f.wallDist[b] ?? 0) + w01 * (f.wallDist[c] ?? 0) + w11 * (f.wallDist[d] ?? 0);
  const nxv = w00 * (f.wallNx[a] ?? 0) + w10 * (f.wallNx[b] ?? 0) + w01 * (f.wallNx[c] ?? 0) + w11 * (f.wallNx[d] ?? 0);
  const nyv = w00 * (f.wallNy[a] ?? 0) + w10 * (f.wallNy[b] ?? 0) + w01 * (f.wallNy[c] ?? 0) + w11 * (f.wallNy[d] ?? 0);
  const L = Math.hypot(nxv, nyv) || 1;
  W[0] = dist;
  W[1] = nxv / L;
  W[2] = nyv / L;
}

/**
 * Advances every particle through the flow. A particle that would reach the surface slides along it:
 * the motion into the surface is removed, so particles split around the leading edge, travel over and
 * under the body, and never pass into it. Particles that leave the view return to the inlet.
 */
export function stepParticles(
  p: Particles,
  g: SmokeGrid,
  wall: FlowFrame,
  dt: number,
  flowSpeed: number,
  box: Box,
  rows: Float32Array,
): void {
  const k = flowSpeed * dt;
  for (let i = 0; i < p.n; i++) {
    let x = p.x[i] ?? 0;
    let y = p.y[i] ?? 0;
    sampleWall(wall, x, y);
    let respawn = (W[0] ?? 0) < 0;
    if (!respawn) {
      sampleGrid(g, x, y);
      let dx = (G[0] ?? 0) * k;
      let dy = (G[1] ?? 0) * k;
      sampleWall(wall, x + dx, y + dy);
      if ((W[0] ?? 0) < WALL_CLEARANCE) {
        const nxw = W[1] ?? 0;
        const nyw = W[2] ?? 0;
        const dn = dx * nxw + dy * nyw;
        if (dn < 0) {
          dx -= dn * nxw;
          dy -= dn * nyw;
        }
        sampleWall(wall, x + dx, y + dy);
        const dist = W[0] ?? 0;
        if (dist < WALL_CLEARANCE) {
          dx += (WALL_CLEARANCE - dist) * (W[1] ?? 0);
          dy += (WALL_CLEARANCE - dist) * (W[2] ?? 0);
        }
      }
      x += dx;
      y += dy;
      if (x > box.x1 || y < box.y0 || y > box.y1 || x < box.x0 - 0.5) respawn = true;
      else {
        p.x[i] = x;
        p.y[i] = y;
      }
    }
    if (respawn) {
      p.x[i] = box.x0 + p.rng() * 0.05;
      p.y[i] = (rows[Math.floor(p.rng() * rows.length)] ?? 0) + (p.rng() - 0.5) * 0.01;
    }
  }
  p.head = (p.head + 1) % HIST;
  for (let i = 0; i < p.n; i++) {
    p.hx[p.head * p.n + i] = p.x[i] ?? 0;
    p.hy[p.head * p.n + i] = p.y[i] ?? 0;
  }
}
