/**
 * Air properties for the tunnel: ISA pressure with altitude, temperature, humidity, and Sutherland viscosity.
 * Constants: R_d = 287.05 J/(kg·K), R_v = 461.5 J/(kg·K), g0 = 9.80665 m/s², ISA lapse rate 6.5 K/km.
 * Pressure follows the ISA altitude law (valid to 11 km); the entered temperature sets density and viscosity.
 * Humidity uses the Magnus/Tetens saturation pressure. Viscosity is dry-air Sutherland (humidity effect ignored).
 */
const R_D = 287.05;
const R_V = 461.5;
const G0 = 9.80665;
const T0 = 288.15;
const P0 = 101325;
const LAPSE = 0.0065;

export type AirInput = { altitudeM: number; tempC: number; humidityPct: number };
export type AirState = { density: number; nu: number; pressurePa: number; tempK: number; muPaS: number };

export function isaPressure(altitudeM: number): number {
  const h = Math.min(11000, Math.max(0, altitudeM));
  return P0 * Math.pow((T0 - LAPSE * h) / T0, G0 / (R_D * LAPSE));
}

/** Saturation vapour pressure in Pa (Magnus/Tetens). */
export function saturationVapourPa(tempC: number): number {
  return 610.78 * Math.exp((17.27 * tempC) / (tempC + 237.3));
}

export function airProperties(input: AirInput): AirState {
  const p = isaPressure(input.altitudeM);
  const tK = input.tempC + 273.15;
  const rh = Math.min(100, Math.max(0, input.humidityPct)) / 100;
  const e = rh * saturationVapourPa(input.tempC);
  const density = (p - e) / (R_D * tK) + e / (R_V * tK);
  const mu = (1.458e-6 * Math.pow(tK, 1.5)) / (tK + 110.4);
  return { density, nu: mu / density, pressurePa: p, tempK: tK, muPaS: mu };
}

/** The tunnel altitude control is in feet. The air model works in metres (ISA is valid to 11 km ≈ 36,089 ft). */
export const ALTITUDE_MAX_FT = 36000;
export function feetToMeters(ft: number): number {
  return ft * 0.3048;
}

