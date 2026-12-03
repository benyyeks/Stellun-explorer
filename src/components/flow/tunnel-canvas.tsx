/**
 * 2D tunnel stage — draws the selected body in a simple test section.
 * Smoke / panel solution layers land here in a later step.
 */
import { useEffect, useRef } from "react";
import type { FlowProfile, TunnelConditions } from "@/lib/flow/types";
import { profilePolyline, rotatePolyline } from "@/lib/flow/geometry";

type Props = {
  profile: FlowProfile | null;
  conditions: TunnelConditions;
};

export function TunnelCanvas({ profile, conditions }: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = parent.clientWidth;
      const h = Math.max(240, parent.clientHeight);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Tunnel background
      ctx.fillStyle = "#0b0c12";
      ctx.fillRect(0, 0, w, h);

      // Soft grid
      ctx.strokeStyle = "rgba(238,242,249,0.06)";
      ctx.lineWidth = 1;
      const step = 40;
      for (let x = 0; x < w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Flow direction chevrons (left → right)
      ctx.fillStyle = "rgba(221,160,95,0.35)";
      for (let y = 30; y < h; y += 48) {
        for (let x = 16; x < w * 0.22; x += 36) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 10, y + 5);
          ctx.lineTo(x, y + 10);
          ctx.closePath();
          ctx.fill();
        }
      }

      if (!profile) {
        ctx.fillStyle = "rgba(238,242,249,0.45)";
        ctx.font = "500 14px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Select a shape from the library", w / 2, h / 2);
        return;
      }

      let pts = profilePolyline(profile);
      const pivot =
        profile.kind === "airfoil" ? { x: 0.25, y: 0 } : undefined;
      pts = rotatePolyline(pts, conditions.alphaDeg, pivot);

      // Fit geometry into the tunnel view
      let minX = Infinity,
        maxX = -Infinity,
        minY = Infinity,
        maxY = -Infinity;
      for (const p of pts) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
      const gw = Math.max(maxX - minX, 1e-6);
      const gh = Math.max(maxY - minY, 1e-6);
      const pad = 0.18;
      const scale = Math.min((w * (1 - 2 * pad)) / gw, (h * (1 - 2 * pad)) / gh);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const toScreen = (p: { x: number; y: number }) => ({
        x: w / 2 + (p.x - cx) * scale,
        y: h / 2 - (p.y - cy) * scale,
      });

      // Body fill
      ctx.beginPath();
      pts.forEach((p, i) => {
        const s = toScreen(p);
        if (i === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(31, 53, 85, 0.92)";
      ctx.fill();
      ctx.strokeStyle = "rgba(221, 160, 95, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Chord reference tick for airfoils
      if (profile.kind === "airfoil") {
        const le = toScreen({ x: minX, y: 0 });
        const te = toScreen({ x: maxX, y: 0 });
        ctx.strokeStyle = "rgba(238,242,249,0.25)";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(le.x, h / 2);
        ctx.lineTo(te.x, h / 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Label
      ctx.fillStyle = "rgba(238,242,249,0.7)";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(profile.name, 14, 22);
      ctx.font = "500 11px system-ui, sans-serif";
      ctx.fillStyle = "rgba(238,242,249,0.45)";
      ctx.fillText(
        `α ${conditions.alphaDeg.toFixed(1)}° · Re ${(
          (conditions.freestreamMs * conditions.chordM) /
          conditions.nu
        ).toExponential(2)}`,
        14,
        40,
      );
    };

    draw();
    const ro = new ResizeObserver(() => draw());
    ro.observe(parent);
    return () => ro.disconnect();
  }, [profile, conditions]);

  return (
    <div className="flow-stage">
      <canvas ref={ref} className="flow-canvas" aria-label="2D wind tunnel view" />
    </div>
  );
}
