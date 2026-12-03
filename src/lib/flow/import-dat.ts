/**
 * Parse Selig / Lednicer style airfoil coordinate files (.dat / .csv text).
 */
import type { FlowProfile, Point2 } from "./types";

export function parseDatCoordinates(text: string): FlowProfile {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 5) {
    throw new Error("File too short — need a name line and coordinate pairs.");
  }

  let name = "Imported airfoil";
  let start = 0;
  // First line may be name (non-numeric) or counts
  const firstNums = lines[0]!.split(/[\s,]+/).filter(Boolean).map(Number);
  if (firstNums.length < 2 || firstNums.some((n) => Number.isNaN(n))) {
    name = lines[0]!.slice(0, 64);
    start = 1;
  }

  const pts: Point2[] = [];
  for (let i = start; i < lines.length; i++) {
    const parts = lines[i]!.split(/[\s,]+/).filter(Boolean);
    if (parts.length < 2) continue;
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    if (Number.isNaN(x) || Number.isNaN(y)) continue;
    // skip header counts like "70 70"
    if (pts.length === 0 && x > 2 && y > 2 && Number.isInteger(x) && Number.isInteger(y)) {
      continue;
    }
    pts.push({ x, y });
  }

  if (pts.length < 8) {
    throw new Error("Could not read enough coordinate pairs (need ≥ 8).");
  }

  // Normalize to chord [0,1] if needed
  let minX = Infinity,
    maxX = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
  }
  const span = maxX - minX || 1;
  const norm = pts.map((p) => ({
    x: (p.x - minX) / span,
    y: p.y / span,
  }));

  if (
    Math.hypot(norm[0]!.x - norm[norm.length - 1]!.x, norm[0]!.y - norm[norm.length - 1]!.y) >
    1e-6
  ) {
    norm.push({ ...norm[0]! });
  }

  const slug =
    "import-" +
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);

  return {
    id: slug + "-" + Date.now().toString(36),
    slug,
    name,
    kind: "airfoil",
    family: "Imported",
    description: "Loaded from coordinate file on this device.",
    params: { naca: "import", thickness: 0.12 },
    points: norm,
    defaultChordM: 1,
    tags: ["import", "airfoil"],
    source: "import",
  };
}
