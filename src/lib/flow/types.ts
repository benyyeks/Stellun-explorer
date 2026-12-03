/**
 * Virtual 2D Flow & Wind Tunnel — shared types.
 * Catalog rows, manual/import drafts, and solver I/O all share these shapes.
 */

export type FlowKind = "airfoil" | "cylinder" | "ellipse" | "bluff" | "custom";

export type Point2 = { x: number; y: number };

/** One selectable body in the tunnel (catalog, manual, or import). */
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
  if (!(c.nu > 0) || !(c.chordM > 0)) return 0;
  return (c.freestreamMs * c.chordM) / c.nu;
}

export const DEFAULT_CONDITIONS: TunnelConditions = {
  alphaDeg: 4,
  freestreamMs: 30,
  chordM: 1,
  density: 1.225,
  nu: 1.5e-5,
};

export type PanelSolution = {
  cl: number;
  cm: number;
  cdEstimate: number;
  cp: number[];
  /** Panel midpoints in body frame (unrotated chord frame). */
  midpoints: Point2[];
  /** Surface speed ratio V/U∞ at each panel. */
  speedRatio: number[];
  separated: boolean;
  assumptions: string[];
};

export type FlowField = {
  nx: number;
  ny: number;
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  /** Row-major u, v (nx * ny). */
  u: Float32Array;
  v: Float32Array;
};

export type SolverOutput = {
  profileId: string;
  conditions: TunnelConditions;
  panel: PanelSolution;
  field: FlowField;
  /** Closed polyline used for the solve (rotated to α). */
  surface: Point2[];
  elapsedMs: number;
};
