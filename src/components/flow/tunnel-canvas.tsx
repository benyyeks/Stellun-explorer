/**
 * 2D tunnel stage — body outline, fine smoke layers, light Cp ticks.
 */
import { useEffect, useRef } from "react";
import type { FlowProfile, SolverOutput, TunnelConditions } from "@/lib/flow/types";
import { profilePolyline, rotatePolyline } from "@/lib/flow/geometry";
import { createSmoke, seedSmoke, stepSmoke, type SmokeState } from "@/lib/flow/smoke";

type Props = {
  profile: FlowProfile | null;
  conditions: TunnelConditions;
  solution: SolverOutput | null;
  solving: boolean;
};

export function TunnelCanvas({ profile, conditions, solution, solving }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smokeRef = useRef<SmokeState | null>(null);
  const solRef = useRef<SolverOutput | null>(null);
  const profileRef = useRef<FlowProfile | null>(null);
  const condRef = useRef(conditions);

  solRef.current = solution;
  profileRef.current = profile;
  condRef.current = conditions;

  // Reseed smoke when the field changes
  useEffect(() => {
    if (!solution) return;
    if (!smokeRef.current) smokeRef.current = createSmoke(1600);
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
      const h = Math.max(260, parent.clientHeight);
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

      ctx.fillStyle = "#0b0c12";
      ctx.fillRect(0, 0, w, h);

      // grid
      ctx.strokeStyle = "rgba(238,242,249,0.05)";
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const sol = solRef.current;
      const prof = profileRef.current;
      const cond = condRef.current;

      // World ↔ screen mapping from solution field or geometry bounds
      let xmin = 0,
        xmax = 1,
        ymin = -0.5,
        ymax = 0.5;
      if (sol) {
        xmin = sol.field.xmin;
        xmax = sol.field.xmax;
        ymin = sol.field.ymin;
        ymax = sol.field.ymax;
      } else if (prof) {
        let pts = profilePolyline(prof);
        const pivot = prof.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined;
        pts = rotatePolyline(pts, cond.alphaDeg, pivot);
        xmin = Infinity;
        xmax = -Infinity;
        ymin = Infinity;
        ymax = -Infinity;
        for (const p of pts) {
          xmin = Math.min(xmin, p.x);
          xmax = Math.max(xmax, p.x);
          ymin = Math.min(ymin, p.y);
          ymax = Math.max(ymax, p.y);
        }
        const gx = xmax - xmin || 1;
        const gy = ymax - ymin || 1;
        xmin -= 0.5 * gx;
        xmax += 0.8 * gx;
        ymin -= 0.6 * gy;
        ymax += 0.6 * gy;
      }

      const worldW = xmax - xmin || 1;
      const worldH = ymax - ymin || 1;
      const scale = Math.min(w / worldW, h / worldH) * 0.92;
      const ox = w / 2 - ((xmin + xmax) / 2) * scale;
      const oy = h / 2 + ((ymin + ymax) / 2) * scale;
      const toS = (x: number, y: number) => ({
        x: ox + x * scale,
        y: oy - y * scale,
      });

      // Smoke
      if (sol && smokeRef.current) {
        stepSmoke(smokeRef.current, sol.field, dt, 0.65);
        const layers = [0.1, 0.07, 0.045];
        for (let layer = 0; layer < 3; layer++) {
          ctx.fillStyle = `rgba(200, 220, 255, ${layers[layer]})`;
          for (const p of smokeRef.current.particles) {
            if (p.layer !== layer) continue;
            const s = toS(p.x, p.y);
            ctx.fillRect(s.x, s.y, 1.1, 1.1);
          }
        }
      }

      // Body
      if (prof) {
        const surface = sol?.surface;
        let pts =
          surface ??
          rotatePolyline(
            profilePolyline(prof),
            cond.alphaDeg,
            prof.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined,
          );
        ctx.beginPath();
        pts.forEach((p, i) => {
          const s = toS(p.x, p.y);
          if (i === 0) ctx.moveTo(s.x, s.y);
          else ctx.lineTo(s.x, s.y);
        });
        ctx.closePath();
        ctx.fillStyle = "rgba(31, 53, 85, 0.94)";
        ctx.fill();
        ctx.strokeStyle = "rgba(221, 160, 95, 0.9)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Light Cp ticks (suction = gold, pressure = cool)
        if (sol && sol.panel.midpoints.length) {
          const cps = sol.panel.cp;
          for (let i = 0; i < sol.panel.midpoints.length; i += 2) {
            const m = sol.panel.midpoints[i]!;
            const cpi = cps[i] ?? 0;
            const s = toS(m.x, m.y);
            const mag = Math.max(-1.2, Math.min(1, cpi));
            ctx.strokeStyle =
              mag < 0
                ? `rgba(221,160,95,${0.25 + Math.min(0.6, -mag * 0.4)})`
                : `rgba(140,180,220,${0.2 + Math.min(0.5, mag * 0.35)})`;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(s.x, s.y - mag * 10);
            ctx.stroke();
          }
        }
      } else {
        ctx.fillStyle = "rgba(238,242,249,0.45)";
        ctx.font = "500 14px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Select a shape from the library", w / 2, h / 2);
      }

      // HUD
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(238,242,249,0.7)";
      ctx.font = "600 12px system-ui, sans-serif";
      if (prof) ctx.fillText(prof.name, 14, 22);
      ctx.font = "500 11px system-ui, sans-serif";
      ctx.fillStyle = "rgba(238,242,249,0.45)";
      ctx.fillText(
        `α ${cond.alphaDeg.toFixed(1)}°` +
          (solving ? " · solving…" : sol ? ` · ${sol.elapsedMs.toFixed(0)} ms` : ""),
        14,
        40,
      );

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
