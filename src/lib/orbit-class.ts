// Places a satellite in its orbit from its own orbital numbers (mean motion and eccentricity),
// so a satellite is shown under the orbit it is actually in, whatever group it belongs to.

export type OrbitClass = "LEO" | "MEO" | "GEO" | "HEO" | "OTHER";

const MU_EARTH_KM3_S2 = 398600.4418; // Earth's gravitational parameter
const EARTH_RADIUS_KM = 6371;
const SIDEREAL_REV_PER_DAY = 1.0027; // one revolution per sidereal day

/**
 * meanMotion: revolutions per day (as in CelesTrak OMM / TLE).
 * eccentricity: 0 = circular.
 */
export function orbitClass(meanMotion: number, eccentricity: number): OrbitClass {
  if (!Number.isFinite(meanMotion) || meanMotion <= 0) return "OTHER";
  const ecc = Number.isFinite(eccentricity) ? eccentricity : 0;
  // Highly elliptical orbits (Molniya-type, transfer orbits) first.
  if (ecc >= 0.25) return "HEO";
  // Geosynchronous: about one revolution per sidereal day (includes inclined GEO / IGSO orbits).
  if (Math.abs(meanMotion - SIDEREAL_REV_PER_DAY) < 0.02) return "GEO";
  // Semi-major axis from the mean motion (Kepler's third law), then altitude above the surface.
  const nRadPerSec = (meanMotion * 2 * Math.PI) / 86400;
  const semiMajorKm = Math.cbrt(MU_EARTH_KM3_S2 / (nRadPerSec * nRadPerSec));
  const altitudeKm = semiMajorKm - EARTH_RADIUS_KM;
  if (altitudeKm < 2000) return "LEO";
  if (altitudeKm < 35000) return "MEO";
  return "OTHER";
}
