import { reynolds } from "./types";
import type { SolverOutput, TunnelConditions } from "./types";

/** Air settings entered by the user (altitude in feet). */
export type AirSettings = { altitudeFt: number; tempC: number; humidityPct: number };

/** One saved simulation run. */
export type RunRecord = {
  id: string;
  label: string;
  profileName: string;
  alphaDeg: number;
  freestreamMs: number;
  chordM: number;
  air: AirSettings;
  densityKgM3: number;
  nuM2S: number;
  re: number;
  cl: number;
  cd: number;
  ld: number;
  cm: number;
  separated: boolean;
};

export const MAX_RUNS = 4;

/** Result rows shown in the comparison table, with the number of decimals used. */
export const COMPARE_ROWS: { key: "cl" | "cd" | "ld" | "cm" | "re"; label: string; digits: number }[] = [
  { key: "cl", label: "Lift coefficient CL", digits: 4 },
  { key: "cd", label: "Drag coefficient CD", digits: 4 },
  { key: "ld", label: "Lift-to-drag L/D", digits: 1 },
  { key: "cm", label: "Moment Cm (c/4)", digits: 4 },
  { key: "re", label: "Reynolds number", digits: 0 },
];

export function makeRunRecord(args: {
  id: string;
  label: string;
  profileName: string;
  conditions: TunnelConditions;
  air: AirSettings;
  solution: SolverOutput;
}): RunRecord {
  const { conditions, solution, air } = args;
  return {
    id: args.id,
    label: args.label,
    profileName: args.profileName,
    alphaDeg: conditions.alphaDeg,
    freestreamMs: conditions.freestreamMs,
    chordM: conditions.chordM,
    air: { ...air },
    densityKgM3: conditions.density,
    nuM2S: conditions.nu,
    re: reynolds(conditions),
    cl: solution.panel.cl,
    cd: solution.panel.cdEstimate,
    ld: solution.panel.ld,
    cm: solution.panel.cm,
    separated: solution.panel.separated,
  };
}

/** Change from a baseline value. The percentage is null when the baseline is zero. */
export function deltaFrom(base: number, value: number): { abs: number; pct: number | null } {
  const abs = value - base;
  const pct = Math.abs(base) > 1e-12 ? (abs / Math.abs(base)) * 100 : null;
  return { abs, pct };
}

/** Adds a run and keeps the most recent MAX_RUNS. */
export function addRun(runs: RunRecord[], run: RunRecord): RunRecord[] {
  return [...runs, run].slice(-MAX_RUNS);
}

type CsvRow = {
  name: string;
  unit: string;
  get: (r: RunRecord) => number | string;
  fmt: (v: number | string) => string;
};

/**
 * Comparison as CSV (RFC 4180). One row per quantity. For each run after the first, the change from
 * Run 1 is given as an absolute value and as a percentage (numeric rows only).
 */
export function runsToCsv(runs: RunRecord[]): string {
  const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const digits = (d: number) => (v: number | string) => (typeof v === "number" ? (Number.isFinite(v) ? v.toFixed(d) : "") : v);
  const rows: CsvRow[] = [
    { name: "Profile", unit: "", get: (r) => r.profileName, fmt: (v) => String(v) },
    { name: "Angle of attack", unit: "deg", get: (r) => r.alphaDeg, fmt: digits(2) },
    { name: "Freestream speed", unit: "m/s", get: (r) => r.freestreamMs, fmt: digits(1) },
    { name: "Chord", unit: "m", get: (r) => r.chordM, fmt: digits(3) },
    { name: "Altitude", unit: "ft", get: (r) => r.air.altitudeFt, fmt: digits(0) },
    { name: "Altitude", unit: "m", get: (r) => r.air.altitudeFt * 0.3048, fmt: digits(0) },
    { name: "Air temperature", unit: "C", get: (r) => r.air.tempC, fmt: digits(1) },
    { name: "Relative humidity", unit: "%", get: (r) => r.air.humidityPct, fmt: digits(0) },
    { name: "Air density", unit: "kg/m3", get: (r) => r.densityKgM3, fmt: digits(4) },
    { name: "Kinematic viscosity", unit: "m2/s", get: (r) => r.nuM2S, fmt: (v) => (typeof v === "number" ? v.toExponential(4) : v) },
    { name: "Reynolds number", unit: "", get: (r) => r.re, fmt: digits(0) },
    { name: "Lift coefficient CL", unit: "", get: (r) => r.cl, fmt: digits(4) },
    { name: "Drag coefficient CD", unit: "", get: (r) => r.cd, fmt: digits(5) },
    { name: "Lift-to-drag L/D", unit: "", get: (r) => r.ld, fmt: digits(2) },
    { name: "Moment coefficient Cm (c/4)", unit: "", get: (r) => r.cm, fmt: digits(5) },
    { name: "Separation flag", unit: "", get: (r) => (r.separated ? "Yes" : "No"), fmt: (v) => String(v) },
  ];
  const header = ["Quantity", "Unit", ...runs.map((r) => r.label)];
  for (let i = 1; i < runs.length; i++) {
    header.push(`Change ${runs[i]!.label} vs ${runs[0]!.label}`, `Change % ${runs[i]!.label} vs ${runs[0]!.label}`);
  }
  const lines = [header.map(esc).join(",")];
  for (const row of rows) {
    const vals = runs.map((r) => row.get(r));
    const cells: string[] = [row.name, row.unit, ...vals.map((v) => row.fmt(v))];
    for (let i = 1; i < runs.length; i++) {
      const a = vals[0];
      const b = vals[i];
      if (typeof a === "number" && typeof b === "number") {
        const d = deltaFrom(a, b);
        cells.push(`${d.abs >= 0 ? "+" : ""}${row.fmt(d.abs)}`, d.pct === null ? "" : `${d.pct >= 0 ? "+" : ""}${d.pct.toFixed(2)}`);
      } else {
        cells.push("", "");
      }
    }
    lines.push(cells.map(esc).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
