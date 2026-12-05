/**
 * SVG chart with axes, legend, and PNG/CSV export.
 * Colours follow STELLUN accent / highlight tokens for light and dark mode.
 */
import { useMemo, useRef } from "react";
import { AXIS_META, type PlotAxis, type PlotSeries } from "@/lib/flow/plot-system";

type Props = {
  title: string;
  xAxis: PlotAxis;
  yAxis: PlotAxis;
  series: PlotSeries[];
};

export function PlotChart({ title, xAxis, yAxis, series }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const layout = useMemo(() => {
    const w = 520;
    const h = 320;
    const pad = { l: 54, r: 18, t: 32, b: 44 };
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
    return { w, h, pad, minX, maxX, minY, maxY, xTo, yTo };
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
      // Match page surface (dark-ish lab)
      ctx.fillStyle = "#1c1a15";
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
      for (const p of s.points) rows.push(`"${s.label}",${p.x},${p.y}`);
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
    <div className="flow-plot-chart glass glass-card">
      <div className="flow-plot-toolbar">
        <span className="flow-plot-title">{title}</span>
        <div className="flow-plot-export">
          <button type="button" className="btn btn-ghost" onClick={exportPng}>
            Export PNG
          </button>
          <button type="button" className="btn btn-ghost" onClick={exportCsv}>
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
        <rect x={0} y={0} width={w} height={h} fill="transparent" rx="12" />
        {Array.from({ length: xTicks + 1 }, (_, i) => {
          const xv = minX + ((maxX - minX) * i) / xTicks;
          const X = xTo(xv);
          return (
            <g key={`xg${i}`}>
              <line x1={X} x2={X} y1={pad.t} y2={h - pad.b} className="flow-plot-grid" />
              <text x={X} y={h - 16} textAnchor="middle" className="flow-plot-tick">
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
              <line x1={pad.l} x2={w - pad.r} y1={Y} y2={Y} className="flow-plot-grid" />
              <text x={pad.l - 6} y={Y + 3} textAnchor="end" className="flow-plot-tick">
                {formatTick(yv)}
              </text>
            </g>
          );
        })}
        <text x={w / 2} y={h - 4} textAnchor="middle" className="flow-plot-axis-label">
          {AXIS_META[xAxis].label}
          {AXIS_META[xAxis].unit !== "—" ? ` (${AXIS_META[xAxis].unit})` : ""}
        </text>
        <text
          x={14}
          y={h / 2}
          textAnchor="middle"
          className="flow-plot-axis-label"
          transform={`rotate(-90 14 ${h / 2})`}
        >
          {AXIS_META[yAxis].label}
        </text>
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
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={s.dashed ? "5 4" : undefined}
            />
          );
        })}
        {series.map((s, i) => (
          <g key={`leg${s.id}`} transform={`translate(${pad.l + i * 120}, 16)`}>
            <line
              x1={0}
              x2={18}
              y1={0}
              y2={0}
              stroke={s.color}
              strokeWidth={2.5}
              strokeDasharray={s.dashed ? "4 3" : undefined}
            />
            <text x={22} y={4} className="flow-plot-legend">
              {s.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function formatTick(v: number): string {
  if (Math.abs(v) >= 1000) return v.toExponential(1);
  if (Math.abs(v) >= 10) return v.toFixed(1);
  return v.toFixed(2);
}
