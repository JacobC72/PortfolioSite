/**
 * Sky coordinates for the scene (SKY-1, SKY-7). Pure functions, no three.js, so they are unit-tested.
 *
 * Frames:
 * - EQJ: J2000 mean equator, x to RA 0h, z to the north celestial pole (astronomy-engine).
 * - GAL: galactic, x to the galactic centre, z to the north galactic pole (astronomy-engine).
 * - World: the scene frame, x east, y up, z south (see data/terrain.ts gridToWorld).
 *
 * Matrices are 3×3, row-major: `m[r][c]`. apply(m, v) = m · v.
 */
import { MakeTime, Observer, RotateVector, Rotation_EQJ_GAL, Rotation_EQJ_HOR, Vector } from 'astronomy-engine';

export type Vec3 = [number, number, number];
export type Mat3 = [Vec3, Vec3, Vec3];

/** The camera's place on Earth: above Glaslyn, Yr Wyddfa. */
export const SITE = { latitude: 53.07, longitude: -4.07, height: 750 } as const;

export function apply(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

export function multiply(a: Mat3, b: Mat3): Mat3 {
  const bt = transpose(b); // rows of bt are the columns of b
  return transpose([apply(a, bt[0]), apply(a, bt[1]), apply(a, bt[2])]);
}

export function transpose(m: Mat3): Mat3 {
  return [
    [m[0][0], m[1][0], m[2][0]],
    [m[0][1], m[1][1], m[2][1]],
    [m[0][2], m[1][2], m[2][2]],
  ];
}

/** Builds a matrix by rotating the basis vectors, so it doesn't depend on astronomy-engine's storage order. */
function fromRotation(rotate: (v: Vec3) => Vec3): Mat3 {
  return transpose([rotate([1, 0, 0]), rotate([0, 1, 0]), rotate([0, 0, 1])]);
}

/** Horizontal (astronomy-engine: x north, y west, z zenith) → world (x east, y up, z south). */
const HOR_TO_WORLD: Mat3 = [
  [0, -1, 0],
  [0, 0, 1],
  [-1, 0, 0],
];

/** EQJ → world at a moment, for the site. Includes precession and nutation; no refraction. */
export function eqjToWorld(date: Date, site = SITE): Mat3 {
  const time = MakeTime(date);
  const rot = Rotation_EQJ_HOR(time, new Observer(site.latitude, site.longitude, site.height));
  const eqjToHor = fromRotation((v) => {
    const r = RotateVector(rot, new Vector(v[0], v[1], v[2], time));
    return [r.x, r.y, r.z];
  });
  return multiply(HOR_TO_WORLD, eqjToHor);
}

/** EQJ → GAL (fixed). */
export const EQJ_TO_GAL: Mat3 = (() => {
  const rot = Rotation_EQJ_GAL();
  const time = MakeTime(new Date(Date.UTC(2000, 0, 1, 12)));
  return fromRotation((v) => {
    const r = RotateVector(rot, new Vector(v[0], v[1], v[2], time));
    return [r.x, r.y, r.z];
  });
})();

/** World → GAL at a moment: what the sky shader uses to look up the Milky Way texture. */
export function worldToGal(date: Date, site = SITE): Mat3 {
  return multiply(EQJ_TO_GAL, transpose(eqjToWorld(date, site)));
}

/** Unit EQJ vector from right ascension and declination in radians. */
export function radec(ra: number, dec: number): Vec3 {
  const c = Math.cos(dec);
  return [c * Math.cos(ra), c * Math.sin(ra), Math.sin(dec)];
}

/** Altitude (degrees above the horizon) and azimuth (compass bearing) of a world direction. */
export function altAz(world: Vec3): { alt: number; az: number } {
  const deg = 180 / Math.PI;
  const alt = Math.asin(Math.max(-1, Math.min(1, world[1]))) * deg;
  const az = (Math.atan2(world[0], -world[2]) * deg + 360) % 360;
  return { alt, az };
}

/** Equirectangular UV of a galactic direction in the Gaia map (centre = galactic centre, l increasing left, v up). */
export function galToUv(g: Vec3): [number, number] {
  const l = Math.atan2(g[1], g[0]);
  const b = Math.asin(Math.max(-1, Math.min(1, g[2])));
  return [0.5 - l / (2 * Math.PI), 0.5 + b / Math.PI];
}
