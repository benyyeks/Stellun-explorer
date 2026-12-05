import { useEffect, useMemo, useRef } from "react";
import type { FlowKind, SolverOutput } from "@/lib/flow/types";
import {
  blendInto,
  buildFlowModel,
  copyFrame,
  createBlendBuffer,
  insideAt,
  sampleFrame,
  SAMPLE,
  type FlowFrame,
} from "@/lib/flow/flow-model";
import {
  createSmoke,
  createSmokeGrid,
  diffusivity,
  paintSmoke,
  resampleFrame,
  SMOKE_NX,
  SMOKE_NY,
  stepSmoke,
  streamRows,
  turbulence,
  type Smoke,
  type SmokeGrid,
} from "@/lib/flow/smoke";
import { createParticles, HIST, stepParticles, type Box, type Particles } from "@/lib/flow/particles";
import { substepCount } from "@/lib/flow/smoke";

/** Time for a run to morph from the previous state to the new one. */
const TRANSITION_MS = 1100;
const PARTICLE_COUNT = 1100;
/** Display speed limit in chords per second. Faster flow would be drawn with more than a cell of motion per step. */
/** Soft display ceiling (chords/s). Physical speed still maps proportionally below this. */
const SPEED_CAP = 6.0;
/** Map solver speed to a display speed that stays distinct across the tunnel range. */
function displaySpeed(raw: number): number {
  // Soft saturation: high speeds still grow, but CFL stays manageable
  const cap = SPEED_CAP;
  const shaped = cap * (1 - Math.exp(-Math.max(0, raw) / 2.8));
  return Math.min(cap, shaped);
}
/** View centre (chord units) and half-width at zoom 1. The view is the same size as the flow field. */
const VIEW_CX = 0.6;
const VIEW_HALF_W = 1.9;

type Props = {
  solution: SolverOutput | null;
  kind: FlowKind;
  profileName: string;
  visualization: "smoke" | "particles";
  showStreamlines: boolean;
  zoom: number;
  solving: boolean;
  caption: string;
};

function viewOf(W: number, H: number, zoom: number) {
  const hw = VIEW_HALF_W / zoom;
  const hh = (hw * H) / W;
  const left = VIEW_CX - hw;
  const kx = W / (2 * hw);
  const ky = H / (2 * hh);
  return {
    X: (x: number) => (x - left) * kx,
    Y: (y: number) => (hh - y) * ky,
  };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) * (-2 * t + 2)) / 2;
}

type DrawOpts = { zoom: number; streams: boolean; caption: string; solving: boolean };

function drawScene(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  f: FlowFrame,
  g: SmokeGrid,
  mode: "smoke" | "particles",
  smoke: Smoke | null,
  parts: Particles | null,
  off: HTMLCanvasElement,
  offCtx: CanvasRenderingContext2D,
  img: ImageData,
  opts: DrawOpts,
): void {
  const v = viewOf(W, H, opts.zoom);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  // Boundary layer: a faint band between the surface and its local edge of the layer.
  if (f.body.length > 2) {
    ctx.beginPath();
    f.body.forEach((p, k) => (k === 0 ? ctx.moveTo(v.X(p.x), v.Y(p.y)) : ctx.lineTo(v.X(p.x), v.Y(p.y))));
    for (let k = f.body.length - 1; k >= 0; k--) {
      const p = f.body[k]!;
      const nrm = f.normals[k]!;
      const d = f.delta[k] ?? 0;
      ctx.lineTo(v.X(p.x + nrm.x * d), v.Y(p.y + nrm.y * d));
    }
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.10)";
    ctx.fill();
  }

  if (mode === "smoke" && smoke) {
    paintSmoke(smoke, img.data);
    offCtx.putImageData(img, 0, 0);
    const xL = v.X(g.x0);
    const xR = v.X(g.x0 + g.nx * g.dx);
    const yT = v.Y(g.y0 + g.ny * g.dy);
    const yB = v.Y(g.y0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(off, xL, yT, xR - xL, yB - yT);
  }

  if (mode === "particles" && parts) {
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = "rgba(240,244,248,0.55)";
    ctx.fillStyle = "rgba(245,248,252,0.9)";
    for (let i = 0; i < parts.n; i++) {
      ctx.beginPath();
      let px = 0;
      let py = 0;
      for (let h = 0; h < HIST; h++) {
        const idx = (((parts.head - (HIST - 1 - h)) % HIST) + HIST) % HIST;
        const qx = parts.hx[idx * parts.n + i] ?? 0;
        const qy = parts.hy[idx * parts.n + i] ?? 0;
        const sx = v.X(qx);
        const sy = v.Y(qy);
        if (h === 0 || Math.hypot(qx - px, qy - py) > 0.3) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
        px = qx;
        py = qy;
      }
      ctx.stroke();
      ctx.fillRect(v.X(parts.x[i] ?? 0) - 0.6, v.Y(parts.y[i] ?? 0) - 0.6, 1.2, 1.2);
    }
  }

  if (opts.streams) {
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    const seeds = 46;
    const h = 0.02;
    const xMax = f.x0 + f.nx * f.dx;
    const yMax = f.y0 + f.ny * f.dy;
    for (let q = 0; q < seeds; q++) {
      let y = f.y0 + 0.03 + (q * (f.ny * f.dy - 0.06)) / (seeds - 1);
      let x = f.x0 + 0.005;
      ctx.beginPath();
      ctx.moveTo(v.X(x), v.Y(y));
      for (let s = 0; s < 260; s++) {
        sampleFrame(f, x, y);
        const u1 = SAMPLE[0] ?? 0;
        const v1 = SAMPLE[1] ?? 0;
        sampleFrame(f, x + 0.5 * h * u1, y + 0.5 * h * v1);
        x += h * (SAMPLE[0] ?? 0);
        y += h * (SAMPLE[1] ?? 0);
        if (x > xMax || x < f.x0 || y > yMax || y < f.y0 || insideAt(f, x, y)) break;
        ctx.lineTo(v.X(x), v.Y(y));
      }
      ctx.stroke();
    }
  }

  ctx.beginPath();
  f.body.forEach((p, k) => (k === 0 ? ctx.moveTo(v.X(p.x), v.Y(p.y)) : ctx.lineTo(v.X(p.x), v.Y(p.y))));
  ctx.closePath();
  ctx.fillStyle = "#000";
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.fillText(opts.caption, 10, 16);
  if (opts.solving) {
    ctx.textAlign = "right";
    ctx.fillText("Solving…", W - 10, 16);
  }
}

export function TunnelCanvas({ solution, kind, profileName, visualization, showStreamlines, zoom, solving, caption }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ visualization, showStreamlines, zoom, solving, caption });
  propsRef.current = { visualization, showStreamlines, zoom, solving, caption };

  const frame = useMemo(() => (solution ? buildFlowModel(solution, kind) : null), [solution, kind]);

  const targetRef = useRef<FlowFrame | null>(null);
  const fromRef = useRef<FlowFrame | null>(null);
  const shownRef = useRef<FlowFrame | null>(null);
  const blendRef = useRef<FlowFrame | null>(null);
  const startRef = useRef(0);
  const smokeRef = useRef<Smoke | null>(null);
  const gridRef = useRef<SmokeGrid | null>(null);
  const partRef = useRef<Particles | null>(null);

  // A new frame starts a morph from whatever is on screen now (unless the profile changed).
  useEffect(() => {
    if (!frame) {
      targetRef.current = null;
      return;
    }
    const shown = shownRef.current;
    fromRef.current = shown && shown.nx === frame.nx && shown.ny === frame.ny ? copyFrame(shown) : null;
    targetRef.current = frame;
    startRef.current = performance.now();
  }, [frame, profileName]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const off = document.createElement("canvas");
    off.width = SMOKE_NX;
    off.height = SMOKE_NY;
    const offCtx = off.getContext("2d");
    if (!offCtx) return;
    const img = offCtx.createImageData(SMOKE_NX, SMOKE_NY);
    const reduce =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const duration = reduce ? 0 : TRANSITION_MS;

    let raf = 0;
    let last = performance.now();
    let time = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      time += dt;
      const W = Math.max(1, Math.round(canvas.clientWidth));
      const H = Math.max(1, Math.round(canvas.clientHeight));
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const p = propsRef.current;
      const target = targetRef.current;
      if (!target) {
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        ctx.font = "13px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fillText("Select a shape to start the tunnel", W / 2, H / 2);
        raf = requestAnimationFrame(loop);
        return;
      }

      const tt = duration > 0 ? Math.min(1, Math.max(0, (now - startRef.current) / duration)) : 1;
      let cur: FlowFrame = target;
      const from = fromRef.current;
      if (from && tt < 1) {
        if (!blendRef.current || blendRef.current.nx !== target.nx || blendRef.current.ny !== target.ny) {
          blendRef.current = createBlendBuffer(target);
        }
        cur = blendInto(from, target, easeInOut(tt), blendRef.current);
      } else {
        fromRef.current = null;
      }
      shownRef.current = cur;

      if (!gridRef.current) {
        gridRef.current = createSmokeGrid(SMOKE_NX, SMOKE_NY, cur.x0, cur.y0, cur.nx * cur.dx, cur.ny * cur.dy);
      }
      const g = gridRef.current;
      resampleFrame(cur, g, time, turbulence(cur.re));
      const box: Box = { x0: cur.x0, x1: cur.x0 + cur.nx * cur.dx, y0: cur.y0, y1: cur.y0 + cur.ny * cur.dy };
      const rows = streamRows(box.y0, box.y1);

      const speedVis = displaySpeed(cur.speed);
      const nSub = substepCount(speedVis, dt, g.dx);
      const dtSub = dt / nSub;
      let sm: Smoke | null = smokeRef.current;
      if (p.visualization === "smoke") {
        if (!sm) {
          sm = createSmoke(SMOKE_NX, SMOKE_NY, box.y0, box.y1);
          smokeRef.current = sm;
          const wsub = substepCount(speedVis, 1 / 30, g.dx);
          for (let w = 0; w < 90; w++) for (let q = 0; q < wsub; q++) stepSmoke(sm, g, 1 / 30 / wsub, speedVis, diffusivity(cur.re));
        }
        for (let q = 0; q < nSub; q++) stepSmoke(sm, g, dtSub, speedVis, diffusivity(cur.re));
      } else {
        if (!partRef.current) partRef.current = createParticles(PARTICLE_COUNT, box, 7);
        for (let q = 0; q < nSub; q++) stepParticles(partRef.current, g, cur, dtSub, speedVis, box, rows);
      }

      drawScene(ctx, W, H, cur, g, p.visualization, sm, partRef.current, off, offCtx, img, {
        zoom: p.zoom,
        streams: p.showStreamlines,
        caption: p.caption,
        solving: p.solving,
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      id="flow-tunnel-view"
      className="flow-tunnel-canvas"
      role="img"
      aria-label={profileName ? `Flow around ${profileName}` : "Wind tunnel"}
    />
  );
}
