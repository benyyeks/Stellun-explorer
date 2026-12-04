import { reynolds } from "./types";
import type { SolverOutput, TunnelConditions } from "./types";

/** Air settings entered by the user (altitude in feet). */
export type AirSettings = { altitudeFt: number; tempC: number; humidityPct: number };

/** One saved simulation run. Inputs and results are stored so runs can be compared later. */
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
