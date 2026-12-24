/**
 * An independent astronomy reference for the tests: J. Meeus, *Astronomical Algorithms* (2nd ed.,
 * 1998), implemented from the book's formulas. tests/scene-sky-time.test.ts checks each against the
 * book's worked examples before the scene is compared with it.
 */
export const DEG = Math.PI / 180;
export const hms = (h: number, m: number, s: number) => (h + m / 60 + s / 3600) * 15;
export const dms = (d: number, m: number, s: number) => Math.sign(d || 1) * (Math.abs(d) + m / 60 + s / 3600);
export const norm360 = (x: number) => ((x % 360) + 360) % 360;
export const jd = (date: Date) => date.getTime() / 86_400_000 + 2_440_587.5;
export const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Meeus 12.4: mean sidereal time at Greenwich, degrees. */
export function gmst(date: Date): number {
  const d = jd(date) - 2_451_545;
  const T = d / 36_525;
  return norm360(280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38_710_000);
}

/** Meeus 21.2–21.4: J2000 mean right ascension and declination to the mean equator of date T. */
export function precess(ra: number, dec: number, T: number): { ra: number; dec: number } {
  const sec = DEG / 3600;
  const zeta = (2306.2181 * T + 0.30188 * T ** 2 + 0.017998 * T ** 3) * sec;
  const z = (2306.2181 * T + 1.09468 * T ** 2 + 0.018203 * T ** 3) * sec;
  const theta = (2004.3109 * T - 0.42665 * T ** 2 - 0.041833 * T ** 3) * sec;
  const a0 = ra * DEG + zeta;
  const d0 = dec * DEG;
  const A = Math.cos(d0) * Math.sin(a0);
  const B = Math.cos(theta) * Math.cos(d0) * Math.cos(a0) - Math.sin(theta) * Math.sin(d0);
  const C = Math.sin(theta) * Math.cos(d0) * Math.cos(a0) + Math.cos(theta) * Math.sin(d0);
  return { ra: norm360((Math.atan2(A, B) + z) / DEG), dec: Math.asin(C) / DEG };
}

/** Meeus 13.5–13.6: altitude, and azimuth as a compass bearing (Meeus counts it from the south). */
export function horizontal(ra: number, dec: number, lst: number, lat: number): { alt: number; az: number } {
  const H = (lst - ra) * DEG;
  const phi = lat * DEG;
  const d = dec * DEG;
  const fromSouth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(d) * Math.cos(phi)) / DEG;
  const alt = Math.asin(Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(H)) / DEG;
  return { alt, az: norm360(fromSouth + 180) };
}
