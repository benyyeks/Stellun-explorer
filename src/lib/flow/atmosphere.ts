/**
 * Air properties for the tunnel.
 * Pressure follows the US Standard Atmosphere 1976 up to 84.852 km. Above that the top layer continues as an
 * isothermal atmosphere, and below sea level the sea-level layer is extended, so every altitude gives a value.
 * Density and viscosity use the air temperature that is entered. Viscosity is dry-air Sutherland.
 */
const R_D = 287.05;
const R_V = 461.5;
const G0 = 9.80665;
const G_OVER_R = G0 / R_D;
const P0 = 101325;
const TOP_H = 84852;

export const ALTITUDE_MAX_FT = 36000;
export function feetToMeters(ft: number): number {
  return ft * 0.3048;
}

export type AirInput = { altitudeM: number; tempC: number; humidityPct: number };
export type AirState = { density: number; nu: number; pressurePa: number; tempK: number; muPaS: number };

type Layer = { h: number; T: number; L: number };
/** Base height (m), base temperature (K) and lapse rate (K/m) of each layer. */
const LAYERS: Layer[] = [
  { h: 0, T: 288.15, L: -0.0065 },
  { h: 11000, T: 216.65, L: 0 },
  { h: 20000, T: 216.65, L: 0.001 },
  { h: 32000, T: 228.65, L: 0.0028 },
  { h: 47000, T: 270.65, L: 0 },
  { h: 51000, T: 270.65, L: -0.0028 },
  { h: 71000, T: 214.65, L: -0.002 },
];

function layerPressure(layer: Layer, pBase: number, dh: number): number {
  if (Math.abs(layer.L) < 1e-12) return pBase * Math.exp((-G_OVER_R * dh) / layer.T);
  const T = layer.T + layer.L * dh;
  return pBase * Math.pow(T / layer.T, -G_OVER_R / layer.L);
}

/** Pressure at each layer base. The last entry is the pressure at the top, 84.852 km. */
const BASE_P: number[] = (() => {
  const out = [P0];
  for (let k = 0; k < LAYERS.length; k++) {
    const layer = LAYERS[k]!;
    const top = k + 1 < LAYERS.length ? LAYERS[k + 1]!.h : TOP_H;
    out.push(layerPressure(layer, out[k]!, top - layer.h));
  }
  return out;
})();

const LAST = LAYERS[LAYERS.length - 1]!;
const TOP_T = LAST.T + LAST.L * (TOP_H - LAST.h);

/** Static pressure (Pa) at any altitude in metres. */
export function isaPressure(altitudeM: number): number {
  if (!Number.isFinite(altitudeM)) return NaN;
  if (altitudeM >= TOP_H) return BASE_P[LAYERS.length]! * Math.exp((-G_OVER_R * (altitudeM - TOP_H)) / TOP_T);
  let k = 0;
  while (k < LAYERS.length - 1 && altitudeM >= LAYERS[k + 1]!.h) k++;
  return layerPressure(LAYERS[k]!, BASE_P[k]!, altitudeM - LAYERS[k]!.h);
}

/** Saturation vapour pressure in Pa (Magnus/Tetens). */
export function saturationVapourPa(tempC: number): number {
  return 610.78 * Math.exp((17.27 * tempC) / (tempC + 237.3));
}

export function airProperties(input: AirInput): AirState {
  const p = isaPressure(input.altitudeM);
  const tK = input.tempC + 273.15;
  if (!(tK > 0)) return { density: NaN, nu: NaN, pressurePa: p, tempK: tK, muPaS: NaN };
  const e = (input.humidityPct / 100) * saturationVapourPa(input.tempC);
  const density = (p - e) / (R_D * tK) + e / (R_V * tK);
  const mu = (1.458e-6 * Math.pow(tK, 1.5)) / (tK + 110.4);
  return { density, nu: mu / density, pressurePa: p, tempK: tK, muPaS: mu };
}
