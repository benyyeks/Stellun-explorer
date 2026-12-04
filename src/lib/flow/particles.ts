import { SAMPLE, insideAt, sampleFrame, type FlowFrame } from "./flow-model";

export type Box = { x0: number; x1: number; y0: number; y1: number };

/** Positions of the last HIST steps, so each particle can be drawn with a short trail. */
export const HIST = 7;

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

/** Advances every particle through the frame; particles that leave or enter the body return to the inlet. */
export function stepParticles(p: Particles, f: FlowFrame, dt: number, flowSpeed: number, box: Box, rows: Float32Array): void {
  const k = flowSpeed * dt;
  for (let i = 0; i < p.n; i++) {
    let x = p.x[i] ?? 0;
    let y = p.y[i] ?? 0;
    sampleFrame(f, x, y);
    x += (SAMPLE[0] ?? 0) * k;
    y += (SAMPLE[1] ?? 0) * k;
    if (x > box.x1 || y < box.y0 || y > box.y1 || insideAt(f, x, y)) {
      x = box.x0 + p.rng() * 0.05;
      y = (rows[Math.floor(p.rng() * rows.length)] ?? 0) + (p.rng() - 0.5) * 0.01;
    }
    p.x[i] = x;
    p.y[i] = y;
  }
  p.head = (p.head + 1) % HIST;
  for (let i = 0; i < p.n; i++) {
    p.hx[p.head * p.n + i] = p.x[i] ?? 0;
    p.hy[p.head * p.n + i] = p.y[i] ?? 0;
  }
}
