import { clamp, sampleFrame, insideAt, type FlowFrame } from "./flow-model";

/** Smoke grid size. Finer than the solver grid, so the streams stay thin. */
export const SMOKE_NX = 240;
export const SMOKE_NY = 135;
/** Number of smoke streams entering from the left, spread across the full height of the view. */
export const STREAMS = 22;

/** Velocity and mask resampled onto the smoke grid. */
export type SmokeGrid = {
  nx: number;
  ny: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  U: Float32Array;
  V: Float32Array;
  inside: Uint8Array;
  /** 0 in the freestream, up to 1 in the wake: where the smoke is allowed to mix. */
  wake: Float32Array;
};

/** Smoke density (0 to 1) on the smoke grid. */
export type Smoke = { nx: number; ny: number; dye: Float32Array; next: Float32Array; yMin: number; yMax: number; time: number };

export function createSmokeGrid(nx: number, ny: number, x0: number, y0: number, width: number, height: number): SmokeGrid {
  return {
    nx, ny, x0, y0,
    dx: width / nx,
    dy: height / ny,
    U: new Float32Array(nx * ny),
    V: new Float32Array(nx * ny),
    inside: new Uint8Array(nx * ny),
    wake: new Float32Array(nx * ny),
  };
}

export function createSmoke(nx: number, ny: number, yMin: number, yMax: number): Smoke {
  return { nx, ny, dye: new Float32Array(nx * ny), next: new Float32Array(nx * ny), yMin, yMax, time: 0 };
}

/** Heights of the stream centres. */
export function streamRows(yMin: number, yMax: number): Float32Array {
  const out = new Float32Array(STREAMS);
  const h = (yMax - yMin) / STREAMS;
  for (let k = 0; k < STREAMS; k++) out[k] = yMin + (k + 0.5) * h;
  return out;
}

/**
 * Smoke density injected at height y at the inlet. Each stream is a fine Gaussian thread whose strength
 * drifts slowly, so the streams read as layers of smoke rather than dots.
 */
export function inletValue(y: number, yMin: number, yMax: number, time: number): number {
  const h = (yMax - yMin) / STREAMS;
  let v = 0;
  for (let k = 0; k < STREAMS; k++) {
    const yk = yMin + (k + 0.5) * h;
    const w = 0.55 + 0.45 * Math.sin(0.9 * time + 1.7 * k);
    const d = (y - yk) / 0.012;
    v += w * Math.exp(-0.5 * d * d);
  }
  return Math.min(0.95, v);
}

/** Wake turbulence level from the Reynolds number: 0 below Re 1e5, 1 above about 3e6. */
export function turbulence(re: number): number {
  return clamp((Math.log10(Math.max(re, 1)) - 5) / 1.5, 0, 1);
}

/**
 * Base smoke diffusivity in chord²/s. The freestream is almost laminar, so the streams stay sharp;
 * the wake multiplies this (see stepSmoke). Thin air (lower Re) mixes less.
 */
export function diffusivity(re: number): number {
  return 0.00003 + 0.00002 * turbulence(re);
}

/** Resamples the frame onto the smoke grid and adds the unsteady wake motion. */
export function resampleFrame(f: FlowFrame, g: SmokeGrid, time: number, turb: number): void {
  for (let j = 0; j < g.ny; j++) {
    const y = g.y0 + (j + 0.5) * g.dy;
    for (let i = 0; i < g.nx; i++) {
      const x = g.x0 + (i + 0.5) * g.dx;
      const idx = j * g.nx + i;
      sampleFrame(f, x, y);
      let u = SAMPLE_U();
      let v = SAMPLE_V();
      g.inside[idx] = insideAt(f, x, y) ? 1 : 0;
      if (x > f.xTE && turb > 0) {
        const s = x - f.xTE;
        const bw = f.bTE + 0.35 * Math.sqrt(s);
        const w = Math.exp(-(((y - f.yTE) / bw) ** 2));
        const amp = 0.05 * turb * clamp(3 * s, 0, 1) * w;
        u += amp * 0.5 * Math.cos(9 * y - 5 * time);
        v += amp * Math.sin(11 * x - 7 * time + 3 * y);
      }
      g.U[idx] = u;
      g.V[idx] = v;
      g.wake[idx] = x > f.xTE ? Math.exp(-(((y - f.yTE) / (f.bTE + 0.35 * Math.sqrt(x - f.xTE))) ** 2)) * clamp(3 * (x - f.xTE), 0, 1) : 0;
    }
  }
}

import { SAMPLE } from "./flow-model";
const SAMPLE_U = () => SAMPLE[0] ?? 0;
const SAMPLE_V = () => SAMPLE[1] ?? 0;

/** Catmull–Rom weights for the four samples around a point at fraction t. */
function cubicWeights(t: number): [number, number, number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    -0.5 * t3 + t2 - 0.5 * t,
    1.5 * t3 - 2.5 * t2 + 1,
    -1.5 * t3 + 2 * t2 + 0.5 * t,
    0.5 * t3 - 0.5 * t2,
  ];
}

/**
 * Bicubic (Catmull–Rom) sample. Cubic interpolation smears thin streams far less than bilinear, which is
 * what keeps the smoke streams separate as they cross the view. The result is clamped to 0–1.
 */
function bicubic(a: Float32Array, nx: number, ny: number, fi: number, fj: number): number {
  const x = clamp(fi, 0, nx - 1);
  const y = clamp(fj, 0, ny - 1);
  const i = Math.floor(x);
  const j = Math.floor(y);
  const wx = cubicWeights(x - i);
  const wy = cubicWeights(y - j);
  let sum = 0;
  for (let m = 0; m < 4; m++) {
    const jj = clamp(j - 1 + m, 0, ny - 1);
    let row = 0;
    for (let n = 0; n < 4; n++) {
      const ii = clamp(i - 1 + n, 0, nx - 1);
      row += (wx[n] ?? 0) * (a[jj * nx + ii] ?? 0);
    }
    sum += (wy[m] ?? 0) * row;
  }
  return clamp(sum, 0, 1);
}

/**
 * One step: semi-Lagrangian advection, diffusion, inlet injection, and no smoke inside the body.
 * flowSpeed converts the velocity field to chords per second.
 */
export function stepSmoke(s: Smoke, g: SmokeGrid, dt: number, flowSpeed: number, kappa: number): void {
  const nx = s.nx;
  const ny = s.ny;
  const d = s.dye;
  const o = s.next;
  const k = flowSpeed * dt;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const idx = j * nx + i;
      if (g.inside[idx]) {
        o[idx] = 0;
        continue;
      }
      const sx = i - ((g.U[idx] ?? 0) * k) / g.dx;
      const sy = j - ((g.V[idx] ?? 0) * k) / g.dy;
      o[idx] = bicubic(d, nx, ny, sx, sy);
    }
  }
  for (let j = 1; j < ny - 1; j++) {
    for (let i = 1; i < nx - 1; i++) {
      const idx = j * nx + i;
      const c = o[idx] ?? 0;
      const kf = kappa * (1 + 24 * (g.wake[idx] ?? 0)) * dt;
      const cx = kf / (g.dx * g.dx);
      const cy = kf / (g.dy * g.dy);
      d[idx] = clamp(
        c + cx * ((o[idx + 1] ?? 0) + (o[idx - 1] ?? 0) - 2 * c) + cy * ((o[idx + nx] ?? 0) + (o[idx - nx] ?? 0) - 2 * c),
        0,
        1,
      );
    }
  }
  for (let i = 0; i < nx; i++) {
    d[i] = o[nx + i] ?? 0;
    d[(ny - 1) * nx + i] = o[(ny - 2) * nx + i] ?? 0;
  }
  for (let j = 0; j < ny; j++) d[j * nx + nx - 1] = o[j * nx + nx - 2] ?? 0;
  const decay = 1 - 0.02 * dt;
  for (let idx = 0; idx < nx * ny; idx++) {
    d[idx] = (d[idx] ?? 0) * decay;
    if (g.inside[idx]) d[idx] = 0;
  }
  for (let j = 0; j < ny; j++) {
    const y = g.y0 + (j + 0.5) * g.dy;
    d[j * nx] = inletValue(y, s.yMin, s.yMax, s.time);
  }
  s.time += dt;
}

/** Writes the smoke as RGBA: soft white, semi-transparent, rows flipped so +y is up. */
export function paintSmoke(s: Smoke, data: Uint8ClampedArray): void {
  const nx = s.nx;
  const ny = s.ny;
  for (let j = 0; j < ny; j++) {
    const row = ny - 1 - j;
    for (let i = 0; i < nx; i++) {
      const v = s.dye[j * nx + i] ?? 0;
      const a = clamp(v * 1.5, 0, 1);
      const p = (row * nx + i) * 4;
      data[p] = 238;
      data[p + 1] = 241;
      data[p + 2] = 245;
      data[p + 3] = Math.round(a * 255 * 0.82);
    }
  }
}

/**
 * Number of substeps for one frame, so that no substep moves the smoke more than 0.8 of a cell.
 * Without this, fast flow moves the picture several cells per frame and the streams break up.
 */
/**
 * Substeps so no step crosses more than 0.8 of a cell.
 * Hard-capped at 8 so one slow frame cannot freeze the page.
 */
export function substepCount(speed: number, dt: number, dx: number): number {
  const need = Math.ceil((Math.abs(speed) * dt) / (Math.max(dx, 1e-9) * 0.8));
  return Math.max(1, Math.min(8, need));
}
