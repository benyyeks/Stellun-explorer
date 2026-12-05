/**
 * MATLAB-style plot builder for the flow lab.
 * Presets fill X/Y; Custom lets the user pick any compatible pair.
 */

export type PlotAxis =
  | "alpha"
  | "cl"
  | "cd"
  | "cm"
  | "ld"
  | "re"
  | "cp"
  | "x_c";

export type PlotSeries = {
  id: string;
  label: string;
  color: string;
  /** Dashed = past stall / not fully modelled */
  dashed?: boolean;
  points: { x: number; y: number }[];
};

export type PlotSpec = {
  title: string;
  xAxis: PlotAxis;
  yAxis: PlotAxis;
  xLabel: string;
  yLabel: string;
  series: PlotSeries[];
};

export type PlotPresetId =
  | "lift_curve"
  | "drag_polar"
  | "moment_curve"
  | "ld_curve"
  | "cp_distribution"
  | "custom";

export type PlotPreset = {
  id: PlotPresetId;
  label: string;
  description: string;
  x: PlotAxis;
  y: PlotAxis;
};

export const PLOT_PRESETS: PlotPreset[] = [
  {
    id: "lift_curve",
    label: "Lift curve (Cl vs α)",
    description: "Section lift against angle of attack",
    x: "alpha",
    y: "cl",
  },
  {
    id: "drag_polar",
    label: "Drag polar (Cd vs Cl)",
    description: "Profile drag against lift",
    x: "cd",
    y: "cl",
  },
  {
    id: "moment_curve",
    label: "Moment curve (Cm vs α)",
    description: "Quarter-chord pitching moment",
    x: "alpha",
    y: "cm",
  },
  {
    id: "ld_curve",
    label: "L/D vs α",
    description: "Lift-to-drag efficiency",
    x: "alpha",
    y: "ld",
  },
  {
    id: "cp_distribution",
    label: "Pressure (Cp vs x/c)",
    description: "Surface pressure at the current angle",
    x: "x_c",
    y: "cp",
  },
  {
    id: "custom",
    label: "Custom…",
    description: "Choose X and Y yourself",
    x: "alpha",
    y: "cl",
  },
];

export const AXIS_META: Record<
  PlotAxis,
  { label: string; unit: string; invertY?: boolean }
> = {
  alpha: { label: "Angle of attack α", unit: "°" },
  cl: { label: "Lift coefficient Cl", unit: "—" },
  cd: { label: "Drag coefficient Cd", unit: "—" },
  cm: { label: "Moment Cm (c/4)", unit: "—" },
  ld: { label: "Lift-to-drag L/D", unit: "—" },
  re: { label: "Reynolds number", unit: "—" },
  cp: { label: "Pressure coefficient Cp", unit: "—", invertY: true },
  x_c: { label: "Chord fraction x/c", unit: "—" },
};

export const SERIES_COLORS = ["#8ca5d6", "#dda05f", "#6bbf82", "#e0806e", "#a9bee3"];

export type SweepPoint = {
  alpha: number;
  cl: number;
  cd: number;
  cm: number;
  ld: number;
  re: number;
  separated: boolean;
};

export function axisValue(p: SweepPoint, axis: PlotAxis): number {
  switch (axis) {
    case "alpha":
      return p.alpha;
    case "cl":
      return p.cl;
    case "cd":
      return p.cd;
    case "cm":
      return p.cm;
    case "ld":
      return p.ld;
    case "re":
      return p.re;
    default:
      return 0;
  }
}

export function buildSweepSeries(
  sweeps: { id: string; label: string; points: SweepPoint[] }[],
  x: PlotAxis,
  y: PlotAxis,
): PlotSeries[] {
  return sweeps.map((s, i) => ({
    id: s.id,
    label: s.label,
    color: SERIES_COLORS[i % SERIES_COLORS.length]!,
    points: s.points.map((p) => ({
      x: axisValue(p, x),
      y: axisValue(p, y),
    })),
    // Mark whole series style; per-point dash handled in renderer via separated flag optional later
    dashed: s.points.some((p) => p.separated && Math.abs(p.alpha) > 14),
  }));
}

export function buildCpSeries(
  midpoints: { x: number; y: number }[],
  cp: number[],
  label: string,
): PlotSeries {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < cp.length; i++) {
    pts.push({ x: midpoints[i]?.x ?? i / Math.max(1, cp.length - 1), y: cp[i]! });
  }
  return {
    id: "cp",
    label,
    color: SERIES_COLORS[0]!,
    points: pts,
  };
}
