/**
 * Virtual 2D Flow & Wind Tunnel — shared types.
 */
export type FlowKind = "airfoil" | "cylinder" | "ellipse" | "bluff" | "custom";
export type Point2 = { x: number; y: number };

export type FlowProfile = {
  id: string;
  slug: string;
  name: string;
  kind: FlowKind;
  family?: string | null;
  description?: string | null;
  params: Record<string, number | string>;
  points?: Point2[] | null;
  defaultChordM: number;
  tags: string[];
  source: "catalog" | "local" | "manual" | "import";
};

export type TunnelConditions = {
  alphaDeg: number;
  freestreamMs: number;
  chordM: number;
  density: number;
  nu: number;
};

export function reynolds(c: TunnelConditions): number {
  if (!(c.nu > 0) || !(c.chordM > 0) || !(c.freestreamMs > 0)) return 0;
  return (c.freestreamMs * c.chordM) / c.nu;
}

export const DEFAULT_CONDITIONS: TunnelConditions = {
  alphaDeg: 4,
  freestreamMs: 40,
  chordM: 1,
  density: 1.225,
  nu: 1.460e-5,
};

export type PanelSolution = {
  cl: number;
  cm: number;
  cdEstimate: number;
  ld: number;
  cp: number[];
  midpoints: Point2[];
  speedRatio: number[];
  separated: boolean;
  alphaL0Deg: number;
  cdMethod: string;
  assumptions: string[];
};

export type FlowField = {
  nx: number;
  ny: number;
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  u: Float32Array;
  v: Float32Array;
};

export type SolverOutput = {
  profileId: string;
  conditions: TunnelConditions;
  panel: PanelSolution;
  field: FlowField;
  surface: Point2[];
  elapsedMs: number;
};
