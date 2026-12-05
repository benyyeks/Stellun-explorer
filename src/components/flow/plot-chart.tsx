/**
 * SVG chart with axes, legend, and PNG/CSV export.
 * Export embeds colours so PNG is full-frame (not cropped).
 */
import { useMemo, useRef } from "react";
import { AXIS_META, type PlotAxis, type PlotSeries } from "@/lib/flow/plot-system";

type Props = {
  title: string;
  xAxis: PlotAxis;
  yAxis: PlotAxis;
  series: PlotSeries[];
};

const BG = "#1c1a15";
const GRID = "rgba(255,250,240,0.12)";
const TICK = "rgba(179,172,157,0.9)";
const LABEL = "rgba(239,236,228,0.78)";

export function PlotChart({ title, xAxis, yAxis, series }: Props) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  const layout = useMemo(() => {
    const w = 640;
    const h = 400;
    const pad = { l: 58, r: 20, t: 36, b: 48 };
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
    const { w, h } = layout;
    // Clone and force explicit pixel size so raster is not cropped
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("width", String(w));
    clone.setAttribute("height", String(h));
    clone.setAttribute("viewBox", `0 0 ${w} ${h}`);
    // Solid background rect already in SVG; ensure xmlns
    if (!clone.getAttribute("xmlns")) {
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    }
    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const a = document.createElement("a");
      a.download = `${title.replace(/\s+/g, "_").toLowerCase()}.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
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
    <div className="flow-plot-chart">
      <div className="flow-plot-toolbar">
        <span className="flow-plot-title">{title}</span>
        <div className="flow-plot-export">
          <button type="button" className="btn btn-sm" onClick={exportPng}>
            Export PNG
          </button>
          <button type="button" className="btn btn-sm" onClick={exportCsv}>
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
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect x={0} y={0} width={w} height={h} fill={BG} rx="12" />
        {Array.from({ length: xTicks + 1 }, (_, i) => {
          const xv = minX + ((maxX - minX) * i) / xTicks;
          const X = xTo(xv);
          return (
            <g key={`xg${i}`}>
              <line x1={X} x2={X} y1={pad.t} y2={h - pad.b} stroke={GRID} strokeWidth={1} />
              <text x={X} y={h - 18} textAnchor="middle" fill={TICK} fontSize={11} fontFamily="system-ui,sans-serif">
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
              <line x1={pad.l} x2={w - pad.r} y1={Y} y2={Y} stroke={GRID} strokeWidth={1} />
              <text x={pad.l - 8} y={Y + 4} textAnchor="end" fill={TICK} fontSize={11} fontFamily="system-ui,sans-serif">
                {formatTick(yv)}
              </text>
            </g>
          );
        })}
        <text
          x={w / 2}
          y={h - 6}
          textAnchor="middle"
          fill={LABEL}
          fontSize={12}
          fontFamily="system-ui,sans-serif"
        >
          {AXIS_META[xAxis].label}
          {AXIS_META[xAxis].unit !== "—" ? ` (${AXIS_META[xAxis].unit})` : ""}
        </text>
        <text
          x={16}
          y={h / 2}
          textAnchor="middle"
          fill={LABEL}
          fontSize={12}
          fontFamily="system-ui,sans-serif"
          transform={`rotate(-90 16 ${h / 2})`}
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
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={s.dashed ? "6 5" : undefined}
            />
          );
        })}
        {series.map((s, i) => (
          <g key={`leg${s.id}`} transform={`translate(${pad.l + i * 130}, 18)`}>
            <line
              x1={0}
              x2={20}
              y1={0}
              y2={0}
              stroke={s.color}
              strokeWidth={2.5}
              strokeDasharray={s.dashed ? "4 3" : undefined}
            />
            <text x={24} y={4} fill={LABEL} fontSize={12} fontFamily="system-ui,sans-serif">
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
