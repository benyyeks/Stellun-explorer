/**
 * Virtual 2D Flow & Wind Tunnel — shared types.
 * Catalog rows, manual/import drafts, and (later) solver I/O all share these shapes.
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
  /** Parametric definition (e.g. NACA code, axis ratio). */
  params: Record<string, number | string>;
  /** Optional discrete polyline; airfoils are chord-normalized to x ∈ [0, 1]. */
  points?: Point2[] | null;
  defaultChordM: number;
  tags: string[];
  source: "catalog" | "local" | "manual" | "import";
};

export type TunnelConditions = {
  /** Angle of attack in degrees (positive = nose up). */
  alphaDeg: number;
  /** Freestream speed U∞ in m/s (display / Reynolds only until viscous model is on). */
  freestreamMs: number;
  /** Reference chord or diameter scale in metres. */
  chordM: number;
  /** Air density kg/m³. */
  density: number;
  /** Kinematic viscosity m²/s (default ~sea-level air). */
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
