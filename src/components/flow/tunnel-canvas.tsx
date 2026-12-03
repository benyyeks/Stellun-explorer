import { useEffect, useRef } from "react";
import type { FlowProfile, SolverOutput, TunnelConditions } from "@/lib/flow/types";
import { profilePolyline, rotatePolyline } from "@/lib/flow/geometry";
import {
  buildStreamlines,
  createSmoke,
  seedSmoke,
  stepSmoke,
  type SmokeState,
} from "@/lib/flow/smoke";

type Props = {
  profile: FlowProfile | null;
  conditions: TunnelConditions;
  solution: SolverOutput | null;
  solving: boolean;
  showStreamlines?: boolean;
  zoom?: number;
};

export function TunnelCanvas({
  profile,
  conditions,
  solution,
  solving,
  showStreamlines = true,
  zoom = 1,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smokeRef = useRef<SmokeState | null>(null);
  const solRef = useRef<SolverOutput | null>(null);
  const profileRef = useRef<FlowProfile | null>(null);
  const condRef = useRef(conditions);
  const zoomRef = useRef(zoom);
  const streamRef = useRef(showStreamlines);

  solRef.current = solution;
  profileRef.current = profile;
  condRef.current = conditions;
  zoomRef.current = zoom;
  streamRef.current = showStreamlines;

  useEffect(() => {
    if (!solution) return;
    if (!smokeRef.current) smokeRef.current = createSmoke(3600);
    seedSmoke(smokeRef.current, solution.field);
  }, [solution]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    let raf = 0;
    let last = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = Math.max(280, parent.clientHeight);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(parent);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#080f21";
      ctx.fillRect(0, 0, w, h);

      const sol = solRef.current;
      const prof = profileRef.current;
      const cond = condRef.current;
      const z = zoomRef.current;

      let xmin = 0, xmax = 1, ymin = -0.5, ymax = 0.5;
      if (sol) {
        xmin = sol.field.xmin; xmax = sol.field.xmax;
        ymin = sol.field.ymin; ymax = sol.field.ymax;
      } else if (prof) {
        let pts = rotatePolyline(
          profilePolyline(prof),
          cond.alphaDeg,
          prof.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined,
        );
        xmin = Infinity; xmax = -Infinity; ymin = Infinity; ymax = -Infinity;
        for (const p of pts) {
          xmin = Math.min(xmin, p.x); xmax = Math.max(xmax, p.x);
          ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y);
        }
        const gx = xmax - xmin || 1, gy = ymax - ymin || 1;
        xmin -= 0.6 * gx; xmax += 1.0 * gx; ymin -= 0.8 * gy; ymax += 0.8 * gy;
      }

      const worldW = (xmax - xmin) / z;
      const worldH = (ymax - ymin) / z;
      const cx = (xmin + xmax) / 2;
      const cy = (ymin + ymax) / 2;
      const scale = Math.min(w / worldW, h / worldH) * 0.92;
      const ox = w / 2 - cx * scale;
      const oy = h / 2 + cy * scale;
      const toS = (x: number, y: number) => ({ x: ox + x * scale, y: oy - y * scale });

      if (sol && streamRef.current) {
        const lines = buildStreamlines(sol.field, 20, 100);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
        ctx.lineWidth = 1;
        for (const poly of lines) {
          ctx.beginPath();
          poly.forEach((p, i) => {
            const s = toS(p.x, p.y);
            if (i === 0) ctx.moveTo(s.x, s.y);
            else ctx.lineTo(s.x, s.y);
          });
          ctx.stroke();
        }
      }

      if (sol && smokeRef.current) {
        stepSmoke(smokeRef.current, sol.field, dt, 0.9);
        const alphas = [0.22, 0.16, 0.11, 0.07];
        for (let layer = 0; layer < 4; layer++) {
          ctx.fillStyle = `rgba(186, 230, 253, ${alphas[layer]})`;
          for (const p of smokeRef.current.particles) {
            if (p.layer !== layer) continue;
            const s = toS(p.x, p.y);
            ctx.fillRect(s.x, s.y, 1.25, 1.25);
          }
        }
      }

      if (prof) {
        const surface =
          sol?.surface ??
          rotatePolyline(
            profilePolyline(prof),
            cond.alphaDeg,
            prof.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined,
          );
        ctx.beginPath();
        surface.forEach((p, i) => {
          const s = toS(p.x, p.y);
          if (i === 0) ctx.moveTo(s.x, s.y);
          else ctx.lineTo(s.x, s.y);
        });
        ctx.closePath();
        ctx.fillStyle = "#1e293b";
        ctx.fill();
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (sol?.panel.midpoints.length) {
          for (let i = 0; i < sol.panel.midpoints.length; i++) {
            const m = sol.panel.midpoints[i]!;
            const cpi = sol.panel.cp[i] ?? 0;
            const s = toS(m.x, m.y);
            const t = Math.max(-2.5, Math.min(1, cpi));
            ctx.fillStyle =
              t < 0
                ? `rgba(56,189,248,${0.35 + Math.min(0.55, -t * 0.25)})`
                : `rgba(245,158,11,${0.25 + Math.min(0.5, t * 0.35)})`;
            ctx.beginPath();
            ctx.arc(s.x, s.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      ctx.fillStyle = "rgba(226,232,240,0.55)";
      ctx.font = "600 11px system-ui,sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("V∞ →", 12, 18);
      if (prof) {
        ctx.fillStyle = "rgba(226,232,240,0.85)";
        ctx.font = "600 12px system-ui,sans-serif";
        ctx.fillText(prof.name, 12, 36);
        ctx.fillStyle = "rgba(148,163,184,0.9)";
        ctx.font = "500 11px system-ui,sans-serif";
        ctx.fillText(
          `α ${cond.alphaDeg >= 0 ? "+" : ""}${cond.alphaDeg.toFixed(1)}°` +
            (solving ? " · solving…" : sol ? ` · ${sol.elapsedMs.toFixed(0)} ms` : ""),
          12,
          52,
        );
      }
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="flow-stage">
      <canvas ref={canvasRef} className="flow-canvas" aria-label="2D wind tunnel view" />
    </div>
  );
}
