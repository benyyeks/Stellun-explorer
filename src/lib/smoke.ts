/**
 * Fine multi-layer smoke particles advected on a steady velocity field.
 */
import type { FlowField } from "./types";

export type SmokeParticle = {
  x: number;
  y: number;
  life: number;
  layer: number;
};

export type SmokeState = {
  particles: SmokeParticle[];
};

const LAYER_COUNT = 3;

export function createSmoke(count = 1400): SmokeState {
  const particles: SmokeParticle[] = [];
  for (let i = 0; i < count; i++) {
    particles.push({
      x: 0,
      y: 0,
      life: Math.random(),
      layer: i % LAYER_COUNT,
    });
  }
  return { particles };
}

function sampleVelocity(
  field: FlowField,
  x: number,
  y: number,
): { u: number; v: number } {
  const { nx, ny, xmin, xmax, ymin, ymax, u, v } = field;
  if (x < xmin || x > xmax || y < ymin || y > ymax) {
    return { u: 1, v: 0 };
  }
  const fx = ((x - xmin) / (xmax - xmin)) * nx - 0.5;
  const fy = ((y - ymin) / (ymax - ymin)) * ny - 0.5;
  const i0 = Math.max(0, Math.min(nx - 1, Math.floor(fx)));
  const j0 = Math.max(0, Math.min(ny - 1, Math.floor(fy)));
  const i1 = Math.min(nx - 1, i0 + 1);
  const j1 = Math.min(ny - 1, j0 + 1);
  const tx = fx - i0;
  const ty = fy - j0;
  const idx = (i: number, j: number) => j * nx + i;
  const u00 = u[idx(i0, j0)]!;
  const u10 = u[idx(i1, j0)]!;
  const u01 = u[idx(i0, j1)]!;
  const u11 = u[idx(i1, j1)]!;
  const v00 = v[idx(i0, j0)]!;
  const v10 = v[idx(i1, j0)]!;
  const v01 = v[idx(i0, j1)]!;
  const v11 = v[idx(i1, j1)]!;
  const uu =
    u00 * (1 - tx) * (1 - ty) +
    u10 * tx * (1 - ty) +
    u01 * (1 - tx) * ty +
    u11 * tx * ty;
  const vv =
    v00 * (1 - tx) * (1 - ty) +
    v10 * tx * (1 - ty) +
    v01 * (1 - tx) * ty +
    v11 * tx * ty;
  return { u: uu, v: vv };
}

function respawn(p: SmokeParticle, field: FlowField) {
  const spanY = field.ymax - field.ymin;
  p.x = field.xmin + Math.random() * (field.xmax - field.xmin) * 0.08;
  p.y = field.ymin + Math.random() * spanY;
  p.life = 0.5 + Math.random() * 0.5;
}

export function seedSmoke(state: SmokeState, field: FlowField) {
  for (const p of state.particles) respawn(p, field);
}

/** Advance smoke one frame. dtSec ~ 1/60. speedScale multiplies field (U∞ normalized). */
export function stepSmoke(
  state: SmokeState,
  field: FlowField,
  dtSec: number,
  speedScale = 0.55,
) {
  for (const p of state.particles) {
    const { u, v } = sampleVelocity(field, p.x, p.y);
    // Stagnant / inside body → respawn
    if (u * u + v * v < 1e-6) {
      respawn(p, field);
      continue;
    }
    const layerSlow = 1 - p.layer * 0.12;
    p.x += u * dtSec * speedScale * layerSlow;
    p.y += v * dtSec * speedScale * layerSlow;
    p.life -= dtSec * (0.12 + p.layer * 0.03);
    if (
      p.life <= 0 ||
      p.x > field.xmax ||
      p.x < field.xmin ||
      p.y > field.ymax ||
      p.y < field.ymin
    ) {
      respawn(p, field);
    }
  }
}
