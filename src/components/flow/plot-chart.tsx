/**
 * SVG chart with axes, legend, hover cursor, and PNG/CSV export.
 */
import { useMemo, useRef, useState } from "react";
import { AXIS_META, type PlotAxis, type PlotSeries } from "@/lib/flow/plot-system";

type Props = {
  title: string;
  xAxis: PlotAxis;
  yAxis: PlotAxis;
  series: PlotSeries[];
};

export function PlotChart({ title, xAxis, yAxis, series }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; label: string } | null>(null);

  const layout = useMemo(() => {
    const w = 520;
    const h = 320;
    const pad = { l: 52, r: 16, t: 28, b: 42 };
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const s of series) {
      for (const p of s.points) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      maxX = 1;
      minY = 0;
      maxY = 1;
    }
    // padding
    const dx = (maxX - minX) * 0.06 || 0.1;
    const dy = (maxY - minY) * 0.08 || 0.1;
    minX -= dx;
    maxX += dx;
    minY -= dy;
    maxY += dy;
    const invertY = AXIS_META[yAxis].invertY === true;
    const xTo = (x: number) => pad.l + ((x - minX) / (maxX - minX || 1)) * (w - pad.l - pad.r);
    const yTo = (y: number) =>
      invertY
        ? pad.t + ((y - minY) / (maxY - minY || 1)) * (h - pad.t - pad.b)
        : pad.t + (1 - (y - minY) / (maxY - minY || 1)) * (h - pad.t - pad.b);
    return { w, h, pad, minX, maxX, minY, maxY, xTo, yTo, invertY };
  }, [series, yAxis]);

  const exportPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = layout.w * 2;
      canvas.height = layout.h * 2;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#0b1220";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const a = document.createElement("a");
      a.download = `${title.replace(/\s+/g, "_").toLowerCase()}.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
    };
    img.src = url;
  };

  const exportCsv = () => {
    const rows = ["series,x,y"];
    for (const s of series) {
      for (const p of s.points) {
        rows.push(`"${s.label}",${p.x},${p.y}`);
      }
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.download = `${title.replace(/\s+/g, "_").toLowerCase()}.csv`;
    a.href = URL.createObjectURL(blob);
    a.click();
  };

  const { w, h, pad, xTo, yTo, minX, maxX, minY, maxY } = layout;
  const xTicks = 5;
  const yTicks = 5;

  return (
    <div className="flow-plot-chart">
      <div className="flow-plot-toolbar">
        <span className="flow-plot-title">{title}</span>
        <div className="flow-plot-export">
          <button type="button" onClick={exportPng}>
            Export PNG
          </button>
          <button type="button" onClick={exportCsv}>
            Export CSV
          </button>
        </div>
      </div>
      <svg
        ref={svgRef}
        className="flow-plot-svg"
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        role="img"
        aria-label={title}
      >
        <rect x={0} y={0} width={w} height={h} fill="#0b1220" rx="12" />
        {/* grid */}
        {Array.from({ length: xTicks + 1 }, (_, i) => {
          const xv = minX + ((maxX - minX) * i) / xTicks;
          const X = xTo(xv);
          return (
            <g key={`xg${i}`}>
              <line x1={X} x2={X} y1={pad.t} y2={h - pad.b} stroke="rgba(148,163,184,0.12)" />
              <text x={X} y={h - 14} textAnchor="middle" fill="rgba(148,163,184,0.75)" fontSize="10">
                {formatTick(xv)}
              </text>
            </g>
          );
        })}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const yv = minY + ((maxY - minY) * i) / yTicks;
          const Y = yTo(yv);
          return (
            <g key={`yg${i}`}>
              <line x1={pad.l} x2={w - pad.r} y1={Y} y2={Y} stroke="rgba(148,163,184,0.12)" />
              <text x={pad.l - 6} y={Y + 3} textAnchor="end" fill="rgba(148,163,184,0.75)" fontSize="10">
                {formatTick(yv)}
              </text>
            </g>
          );
        })}
        {/* axes labels */}
        <text x={w / 2} y={h - 4} textAnchor="middle" fill="rgba(226,232,240,0.7)" fontSize="11">
          {AXIS_META[xAxis].label}
          {AXIS_META[xAxis].unit !== "—" ? ` (${AXIS_META[xAxis].unit})` : ""}
        </text>
        <text
          x={14}
          y={h / 2}
          textAnchor="middle"
          fill="rgba(226,232,240,0.7)"
          fontSize="11"
          transform={`rotate(-90 14 ${h / 2})`}
        >
          {AXIS_META[yAxis].label}
        </text>
        {/* series */}
        {series.map((s) => {
          const d = s.points
            .map((p, i) => `${i === 0 ? "M" : "L"} ${xTo(p.x).toFixed(2)} ${yTo(p.y).toFixed(2)}`)
            .join(" ");
          return (
            <path
              key={s.id}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth={2.2}
              strokeDasharray={s.dashed ? "5 4" : undefined}
            />
          );
        })}
        {/* legend */}
        {series.map((s, i) => (
          <g key={`leg${s.id}`} transform={`translate(${pad.l + i * 110}, 14)`}>
            <line x1={0} x2={16} y1={0} y2={0} stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? "4 3" : undefined} />
            <text x={20} y={4} fill="rgba(226,232,240,0.85)" fontSize="11">
              {s.label}
            </text>
          </g>
        ))}
      </svg>
      {hover ? (
        <p className="flow-plot-hover">
          {hover.label}: ({hover.x.toFixed(3)}, {hover.y.toFixed(3)})
        </p>
      ) : null}
    </div>
  );
}

function formatTick(v: number): string {
  if (Math.abs(v) >= 1000) return v.toExponential(1);
  if (Math.abs(v) >= 10) return v.toFixed(1);
  return v.toFixed(2);
}
