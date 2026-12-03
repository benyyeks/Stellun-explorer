import type { FlowField, Point2 } from "./types";

export type SmokeParticle = { x: number; y: number; life: number; layer: number };
export type SmokeState = { particles: SmokeParticle[] };

export function createSmoke(count = 3600): SmokeState {
  const particles: SmokeParticle[] = [];
  for (let i = 0; i < count; i++) {
    particles.push({ x: 0, y: 0, life: Math.random(), layer: i % 4 });
  }
  return { particles };
}

function sampleVelocity(field: FlowField, x: number, y: number): { u: number; v: number } {
  const { nx, ny, xmin, xmax, ymin, ymax, u, v } = field;
  if (x < xmin || x > xmax || y < ymin || y > ymax) return { u: 1, v: 0 };
  const fx = ((x - xmin) / (xmax - xmin)) * nx - 0.5;
  const fy = ((y - ymin) / (ymax - ymin)) * ny - 0.5;
  const i0 = Math.max(0, Math.min(nx - 1, Math.floor(fx)));
  const j0 = Math.max(0, Math.min(ny - 1, Math.floor(fy)));
  const i1 = Math.min(nx - 1, i0 + 1);
  const j1 = Math.min(ny - 1, j0 + 1);
  const tx = fx - i0;
  const ty = fy - j0;
  const idx = (i: number, j: number) => j * nx + i;
  const uu =
    u[idx(i0, j0)]! * (1 - tx) * (1 - ty) +
    u[idx(i1, j0)]! * tx * (1 - ty) +
    u[idx(i0, j1)]! * (1 - tx) * ty +
    u[idx(i1, j1)]! * tx * ty;
  const vv =
    v[idx(i0, j0)]! * (1 - tx) * (1 - ty) +
    v[idx(i1, j0)]! * tx * (1 - ty) +
    v[idx(i0, j1)]! * (1 - tx) * ty +
    v[idx(i1, j1)]! * tx * ty;
  return { u: uu, v: vv };
}

function respawn(p: SmokeParticle, field: FlowField) {
  p.x = field.xmin + (field.xmax - field.xmin) * (0.02 + Math.random() * 0.04);
  p.y = field.ymin + Math.random() * (field.ymax - field.ymin);
  p.life = 0.55 + Math.random() * 0.45;
}

export function seedSmoke(state: SmokeState, field: FlowField) {
  for (const p of state.particles) respawn(p, field);
}

export function stepSmoke(state: SmokeState, field: FlowField, dtSec: number, speedScale = 0.9) {
  for (const p of state.particles) {
    const { u, v } = sampleVelocity(field, p.x, p.y);
    if (u * u + v * v < 1e-8) {
      respawn(p, field);
      continue;
    }
    const slow = 1 - p.layer * 0.08;
    p.x += u * dtSec * speedScale * slow;
    p.y += v * dtSec * speedScale * slow;
    p.life -= dtSec * (0.08 + p.layer * 0.02);
    if (p.life <= 0 || p.x > field.xmax || p.x < field.xmin - 0.05 || p.y > field.ymax || p.y < field.ymin) {
      respawn(p, field);
    }
  }
}

export function buildStreamlines(field: FlowField, lines = 20, steps = 100): Point2[][] {
  const out: Point2[][] = [];
  for (let k = 0; k < lines; k++) {
    const y0 = field.ymin + ((field.ymax - field.ymin) * (k + 0.5)) / lines;
    let x = field.xmin + (field.xmax - field.xmin) * 0.03;
    let y = y0;
    const poly: Point2[] = [{ x, y }];
    for (let s = 0; s < steps; s++) {
      const { u, v } = sampleVelocity(field, x, y);
      const sp = Math.hypot(u, v);
      if (sp < 1e-6) break;
      const ds = (field.xmax - field.xmin) / steps;
      x += (u / sp) * ds;
      y += (v / sp) * ds;
      if (x > field.xmax || y < field.ymin || y > field.ymax) break;
      poly.push({ x, y });
    }
    if (poly.length > 4) out.push(poly);
  }
  return out;
}
