/**
 * Profile-drag estimate from a simple integral boundary-layer walk on the
 * surface speed distribution (Thwaites laminar → transition → turbulent
 * momentum integral), closed with the Squire–Young formula at the TE.
 *
 * This is still 2D engineering-level physics — not RANS — but it tracks
 * Re, thickness, and Cl trends far better than Cd0 + k Cl² alone.
 */
import type { Point2 } from "./types";

export type BlPanel = {
  /** Arc length from LE along this surface branch (m, chord-scaled). */
  s: number;
  /** Panel length (m). */
  ds: number;
  /** Edge speed ratio Ue/U∞ (≥ 0). */
  ue: number;
  /** x/c for reference. */
  xc: number;
};

/**
 * Build upper/lower surface strips from midpoints ordered TE→upper→LE→lower→TE.
 * We split at minimum x (LE) into upper and lower runs from LE → TE.
 */
export function splitSurfaces(
  midpoints: Point2[],
  speedRatio: number[],
  chordM: number,
): { upper: BlPanel[]; lower: BlPanel[] } {
  if (midpoints.length < 6) return { upper: [], lower: [] };

  let leIdx = 0;
  let minX = Infinity;
  for (let i = 0; i < midpoints.length; i++) {
    if (midpoints[i]!.x < minX) {
      minX = midpoints[i]!.x;
      leIdx = i;
    }
  }

  // Walk LE → TE on upper: decreasing index toward TE-start (index 0 region)
  // Geometry order: [0]=TE upper side … → LE → … → TE lower
  const upperIdx: number[] = [];
  const lowerIdx: number[] = [];

  // From LE backward to 0 (upper surface toward TE)
  for (let i = leIdx; i >= 0; i--) upperIdx.push(i);
  // From LE forward to end (lower surface toward TE)
  for (let i = leIdx; i < midpoints.length; i++) lowerIdx.push(i);

  const toStrip = (idxs: number[]): BlPanel[] => {
    const out: BlPanel[] = [];
    let s = 0;
    for (let k = 0; k < idxs.length; k++) {
      const i = idxs[k]!;
      const ue = Math.max(0.02, Math.abs(speedRatio[i] ?? 1));
      let ds = chordM * 0.01;
      if (k > 0) {
        const a = midpoints[idxs[k - 1]!]!;
        const b = midpoints[i]!;
        ds = Math.hypot(b.x - a.x, b.y - a.y) * chordM;
      }
      s += ds;
      out.push({ s, ds, ue, xc: midpoints[i]!.x });
    }
    return out;
  };

  return { upper: toStrip(upperIdx), lower: toStrip(lowerIdx) };
}

function runStrip(
  strip: BlPanel[],
  Uinf: number,
  nu: number,
): { thetaTe: number; Hte: number; ueTe: number } {
  if (strip.length < 2) return { thetaTe: 0, Hte: 2.3, ueTe: 1 };

  let theta = 1e-7; // momentum thickness (m)
  let H = 2.6; // shape factor laminar
  let turbulent = false;
  const ReCrit = 450; // transition on Re_theta * roughly

  for (let i = 1; i < strip.length; i++) {
    const p = strip[i]!;
    const prev = strip[i - 1]!;
    const ds = Math.max(p.ds, 1e-9);
    const ue = p.ue * Uinf;
    const due_ds = ((p.ue - prev.ue) * Uinf) / ds;
    const ReTheta = (ue * theta) / nu;

    // Transition
    if (!turbulent && ReTheta > ReCrit && p.xc > 0.08) {
      turbulent = true;
      H = 1.4;
    }

    if (!turbulent) {
      // Thwaites: d(θ²)/ds ≈ 0.45 ν/Ue - λ-related; simplified integration
      const lambda = (theta * theta / nu) * due_ds;
      const lClamp = Math.max(-0.09, Math.min(0.25, lambda));
      // dθ/ds ≈ (ν/Ue²)*(0.45/2)/θ_factor — use standard march:
      const dTheta2 = ds * ((0.45 * nu) / Math.max(ue, 1e-6));
      // pressure-gradient correction
      const corr = 1 - 3 * lClamp;
      theta = Math.sqrt(Math.max(1e-14, theta * theta + dTheta2 * Math.max(0.2, corr)));
      H = lClamp < -0.06 ? 3.5 : 2.6 - 1.2 * lClamp;
      if (lClamp < -0.09) {
        // laminar separation — freeze growth, flag high H
        H = 4.0;
      }
    } else {
      // Ludwieg–Tillman / Head-like turbulent: cf and entrainment simplified
      const ReT = Math.max(ReTheta, 200);
      const cf =
        0.246 * Math.pow(10, -0.678 * H) * Math.pow(ReT, -0.268);
      // von Karman: dθ/ds + (H+2)(θ/Ue)dUe/ds = cf/2
      const dTheta =
        (cf / 2) * ds -
        (H + 2) * (theta / Math.max(ue, 1e-6)) * due_ds * ds;
      theta = Math.max(1e-8, theta + dTheta);
      // Shape factor: rises in adverse gradient
      if (due_ds < 0) H = Math.min(2.8, H + (-due_ds / Math.max(ue, 1)) * ds * 3);
      else H = Math.max(1.3, H - 0.01);
    }
  }

  const last = strip[strip.length - 1]!;
  return { thetaTe: theta, Hte: H, ueTe: last.ue };
}

/**
 * Squire–Young profile drag coefficient (2D):
 *   Cd = 2 θ_TE (Ue_TE/U∞)^((H+5)/2)   summed both surfaces.
 */
export function squireYoungCd(
  midpoints: Point2[],
  speedRatio: number[],
  chordM: number,
  Uinf: number,
  nu: number,
): { cd: number; detail: string } {
  const { upper, lower } = splitSurfaces(midpoints, speedRatio, chordM);
  const u = runStrip(upper, Uinf, nu);
  const l = runStrip(lower, Uinf, nu);

  const term = (theta: number, H: number, ue: number) => {
    const ratio = Math.max(0.15, ue);
    return 2 * (theta / chordM) * Math.pow(ratio, (H + 5) / 2);
  };

  let cd = term(u.thetaTe, u.Hte, u.ueTe) + term(l.thetaTe, l.Hte, l.ueTe);

  // Numerical floor / ceiling for section data at typical Re
  cd = Math.max(0.0035, Math.min(0.25, cd));

  return {
    cd,
    detail: `Squire–Young BL (θᵤ=${(u.thetaTe * 1e6).toFixed(0)}µm, θₗ=${(l.thetaTe * 1e6).toFixed(0)}µm)`,
  };
}

/** Extra pressure-drag penalty when the panel speed shows separation-like recovery. */
/**
 * Smooth pressure-drag penalty from adverse surface-speed recovery.
 * Uses continuous metrics only (no per-panel counting) so Cd does not
 * zigzag between neighbouring angles.
 */
export function separationPressureCd(
  speedRatio: number[],
  alphaDeg: number,
  alreadySeparated: boolean,
): number {
  if (!speedRatio.length) return alreadySeparated ? 0.02 : 0;
  let maxDrop = 0;
  let meanUe = 0;
  for (let i = 0; i < speedRatio.length; i++) meanUe += Math.abs(speedRatio[i] ?? 0);
  meanUe /= speedRatio.length;
  for (let i = 1; i < speedRatio.length; i++) {
    const prev = Math.abs(speedRatio[i - 1] ?? 0);
    const cur = Math.abs(speedRatio[i] ?? 0);
    const drop = prev - cur; // positive = adverse
    if (drop > maxDrop) maxDrop = drop;
  }
  // Continuous 0..1 severity from the strongest local deceleration
  const severity = Math.min(1, maxDrop / 0.55);
  const alphaFactor = Math.min(1, Math.abs(alphaDeg) / 14);
  let pen = 0.018 * severity * (0.35 + 0.65 * alphaFactor);
  if (alreadySeparated) {
    // Soft ramp past nominal stall onset — smooth in α
    const over = Math.max(0, Math.abs(alphaDeg) - 12);
    pen += 0.01 + 0.012 * Math.min(1, over / 8);
  }
  // Thin sections at low α keep a floor near pure friction Cd
  if (Math.abs(alphaDeg) < 2 && severity < 0.15) pen *= 0.25;
  return Math.min(0.09, pen);
}
