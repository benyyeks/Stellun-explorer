/**
 * Flow profile catalog: Supabase public.flow_profiles, with local fallbacks
 * so the lab works before the table is filled or if the network fails.
 */
import { supabase } from "@/integrations/supabase/client";
import type { FlowKind, FlowProfile, Point2 } from "./types";

const LOCAL_FALLBACKS: FlowProfile[] = [
  {
    id: "naca-0012",
    slug: "naca-0012",
    name: "NACA 0012",
    kind: "airfoil",
    family: "NACA 4-digit",
    description: "Symmetric 12% thick airfoil. Good baseline for linear Cl–α checks.",
    params: { naca: "0012", thickness: 0.12, camber: 0, camber_loc: 0 },
    defaultChordM: 1,
    tags: ["airfoil", "naca", "symmetric"],
    source: "local",
  },
  {
    id: "naca-2412",
    slug: "naca-2412",
    name: "NACA 2412",
    kind: "airfoil",
    family: "NACA 4-digit",
    description: "Cambered 12% thick section. Common training airfoil.",
    params: { naca: "2412", thickness: 0.12, camber: 0.02, camber_loc: 0.4 },
    defaultChordM: 1,
    tags: ["airfoil", "naca", "cambered"],
    source: "local",
  },
  {
    id: "naca-4412",
    slug: "naca-4412",
    name: "NACA 4412",
    kind: "airfoil",
    family: "NACA 4-digit",
    description: "Higher camber 12% section for stronger lift at moderate α.",
    params: { naca: "4412", thickness: 0.12, camber: 0.04, camber_loc: 0.4 },
    defaultChordM: 1,
    tags: ["airfoil", "naca", "cambered"],
    source: "local",
  },
  {
    id: "cylinder",
    slug: "cylinder",
    name: "Circular cylinder",
    kind: "cylinder",
    family: "Canonical",
    description: "Bluff body reference. Expect a large separated wake in real flow.",
    params: { radius_ratio: 0.5 },
    defaultChordM: 1,
    tags: ["bluff", "cylinder"],
    source: "local",
  },
  {
    id: "ellipse-2-1",
    slug: "ellipse-2-1",
    name: "Ellipse 2:1",
    kind: "ellipse",
    family: "Canonical",
    description: "Smooth elongated section. Useful contrast to a circular cylinder.",
    params: { axis_ratio: 2.0 },
    defaultChordM: 1,
    tags: ["ellipse", "smooth"],
    source: "local",
  },
];

type DbRow = {
  id: string;
  slug: string;
  name: string;
  kind: string;
  family: string | null;
  description: string | null;
  params: Record<string, number | string> | null;
  points: Point2[] | null;
  default_chord_m: number | null;
  tags: string[] | null;
};

function rowToProfile(row: DbRow): FlowProfile | null {
  const kind = row.kind as FlowKind;
  if (!["airfoil", "cylinder", "ellipse", "bluff", "custom"].includes(kind)) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    kind,
    family: row.family,
    description: row.description,
    params: row.params ?? {},
    points: Array.isArray(row.points) ? row.points : null,
    defaultChordM: Number(row.default_chord_m ?? 1) || 1,
    tags: Array.isArray(row.tags) ? row.tags : [],
    source: "catalog",
  };
}

/**
 * Load published catalog rows. On any failure, returns local fallbacks
 * so the workspace still opens.
 */
export async function loadFlowProfiles(): Promise<{
  profiles: FlowProfile[];
  source: "catalog" | "local";
  error?: string;
}> {
  try {
    const query = supabase
      .from("flow_profiles")
      .select(
        "id, slug, name, kind, family, description, params, points, default_chord_m, tags",
      )
      .eq("is_published", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });

    // Never leave the library on "Loading": after 8 seconds, show the built-in shapes instead.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Catalog request timed out")), 8000);
    });
    let result;
    try {
      result = await Promise.race([query, timeout]);
    } finally {
      clearTimeout(timer);
    }
    const { data, error } = result;

    if (error) {
      return {
        profiles: LOCAL_FALLBACKS,
        source: "local",
        error: error.message,
      };
    }
    const rows = (data ?? [])
      .map((r) => rowToProfile(r as DbRow))
      .filter((p): p is FlowProfile => p !== null);

    if (rows.length === 0) {
      return { profiles: LOCAL_FALLBACKS, source: "local" };
    }
    return { profiles: rows, source: "catalog" };
  } catch (e) {
    return {
      profiles: LOCAL_FALLBACKS,
      source: "local",
      error: e instanceof Error ? e.message : "Catalog unavailable",
    };
  }
}

export function localFlowFallbacks(): FlowProfile[] {
  return LOCAL_FALLBACKS.slice();
}
