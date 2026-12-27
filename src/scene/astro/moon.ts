/**
 * The moon (SKY-3): tonight's phase at its real place over the site. Pure functions, no three.js,
 * so they are unit-tested (tests/scene-moon.test.ts).
 *
 * The stars show the composed hero night, but the moon is real: its time is the
 * clock, or ?t= / ?moon= in deterministic mode. Its direction is topocentric (the moon's parallax
 * from a hillside is up to a degree), without refraction, like the stars.
 *
 * Kept small for the scene budget: the moon comes from astronomy-engine's lunar theory (GeoMoon)
 * and goes through the stars' own J2000 → world matrix; the sun from Meeus's low-accuracy formula
 * (ch. 25, ~0.01°), which is plenty to shade the disc and name the phase. (astronomy-engine's
 * Equator/Illumination/MoonPhase would pull in its planetary tables: about 20 KB gzipped.)
 */
import { GeoMoon, MakeTime, ObserverVector, Observer, RotateVector, Rotation_ECL_EQJ, Rotation_EQJ_ECL, Vector } from 'astronomy-engine';
import { SITE, altAz, apply, eqjToWorld, type Vec3 } from './coords';

/** The eight names of the moon's phase, as keys (the readout's copy names them, phase 5 stage 3). */
export const MOON_PHASES = [
  'new',
  'waxing-crescent',
  'first-quarter',
  'waxing-gibbous',
  'full',
  'waning-gibbous',
  'last-quarter',
  'waning-crescent',
] as const;
export type MoonPhaseName = (typeof MOON_PHASES)[number];

export interface MoonState {
  /** Unit world direction to the moon (x east, y up, z south). */
  direction: Vec3;
  /** Unit world direction to the sun at the same moment (shades the disc). */
  sun: Vec3;
  /** Unit world direction of the moon's north, near enough the ecliptic pole (it leans 1.5°): turns its face. */
  north: Vec3;
  /** Degrees above the horizon (negative once it has set). */
  altitude: number;
  /** Compass bearing, degrees. */
  azimuth: number;
  /** Fraction of the disc lit, 0 (new) to 1 (full). */
  illuminated: number;
  /** Ecliptic longitude of the moon minus the sun's, degrees: 0 new, 90 first quarter, 180 full. */
  elongation: number;
  phase: MoonPhaseName;
}

const DEG = Math.PI / 180;
const norm360 = (x: number) => ((x % 360) + 360) % 360;
const unit = (v: Vec3): Vec3 => {
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n];
};

/** Phase name from the elongation: eight equal arcs, each centred on its exact phase. */
export function phaseName(elongation: number): MoonPhaseName {
  const i = Math.round(norm360(elongation) / 45) % 8;
  return MOON_PHASES[i] ?? 'new';
}

/** World direction from altitude and compass bearing, degrees. */
export function horizonToWorld(altitude: number, azimuth: number): Vec3 {
  const alt = altitude * DEG;
  const az = azimuth * DEG;
  return [Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)];
}

/**
 * The sun's geometric ecliptic longitude on the J2000 ecliptic, degrees (Meeus 25.2–25.4, low
 * accuracy, then back from the equinox of date to J2000 by the general precession, Meeus 21.6).
 */
export function sunLongitudeJ2000(date: Date): number {
  const T = (date.getTime() / 86_400_000 + 2_440_587.5 - 2_451_545) / 36_525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * DEG;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  return norm360(L0 + C - 1.396971 * T);
}

function rotate(rotation: ReturnType<typeof Rotation_EQJ_ECL>, v: Vec3, time: ReturnType<typeof MakeTime>): Vec3 {
  const r = RotateVector(rotation, new Vector(v[0], v[1], v[2], time));
  return [r.x, r.y, r.z];
}

export function moonAt(date: Date, site = SITE): MoonState {
  const time = MakeTime(date);
  // Geocentric moon and the observer, both J2000 equatorial, in AU: their difference is the moon
  // as seen from the hillside.
  const geo = GeoMoon(time);
  const obs = ObserverVector(time, new Observer(site.latitude, site.longitude, site.height), false);
  const topo: Vec3 = [geo.x - obs.x, geo.y - obs.y, geo.z - obs.z];
  const toWorld = eqjToWorld(date, site);
  const direction = unit(apply(toWorld, topo));
  const { alt, az } = altAz(direction);

  // The sun, on the ecliptic (its latitude never exceeds 1.2″), into J2000 equatorial.
  const lambda = sunLongitudeJ2000(date) * DEG;
  const sunEqj = rotate(Rotation_ECL_EQJ(), [Math.cos(lambda), Math.sin(lambda), 0], time);
  const sun = unit(apply(toWorld, sunEqj));

  const north = unit(apply(toWorld, rotate(Rotation_ECL_EQJ(), [0, 0, 1], time)));

  // Phase: the moon's ecliptic longitude (geocentric) minus the sun's.
  const moonEcl = rotate(Rotation_EQJ_ECL(), [geo.x, geo.y, geo.z], time);
  const elongation = norm360(Math.atan2(moonEcl[1], moonEcl[0]) / DEG - lambda / DEG);
  // Lit fraction (Meeus 48.1 with the phase angle taken as 180° minus the moon–sun angle ψ).
  const geoUnit = unit([geo.x, geo.y, geo.z]);
  const cosPsi = geoUnit[0] * sunEqj[0] + geoUnit[1] * sunEqj[1] + geoUnit[2] * sunEqj[2];
  return {
    direction,
    sun,
    north,
    altitude: alt,
    azimuth: az,
    illuminated: (1 - cosPsi) / 2,
    elongation,
    phase: phaseName(elongation),
  };
}

/**
 * The moon placed for the frame: the real moon stands in the camera's view only
 * about 7% of the time, so it is drawn at a composed spot (like the aurora) with its real phase.
 * The sun (and the moon's north) is carried over in the moon's own frame (right and up as seen from the ground, as the
 * shader shades it), so the lit side keeps its real size and its real tilt.
 */
export function composeMoon(m: MoonState, altitude: number, bearing: number): MoonState {
  const frame = (d: Vec3) => {
    const right = unit([-d[2], 0, d[0]]); // cross(d, up): to the right of the moon, seen from the ground
    const up: Vec3 = [right[1] * d[2] - right[2] * d[1], right[2] * d[0] - right[0] * d[2], right[0] * d[1] - right[1] * d[0]];
    return { right, up };
  };
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const real = frame(m.direction);
  const direction = horizonToWorld(altitude, bearing);
  const shown = frame(direction);
  const carry = (v: Vec3) => {
    const [x, y, z] = [dot(v, real.right), dot(v, real.up), dot(v, m.direction)];
    return unit([0, 1, 2].map((i) => shown.right[i]! * x + shown.up[i]! * y + direction[i]! * z) as Vec3);
  };
  return { ...m, direction, sun: carry(m.sun), north: carry(m.north), altitude, azimuth: bearing };
}

/**
 * Whether the moon is drawn, 0 to 1: not within a day or so of new moon, when under 2% of it is lit
 * and there is nothing to see.
 */
export function moonShown(illuminated: number): number {
  const t = Math.min(1, Math.max(0, (illuminated - 0.01) / 0.02));
  return t * t * (3 - 2 * t);
}

/**
 * How much the moon lights the night, 0 to 1: its lit fraction, fading out as it sinks through the
 * last few degrees above the horizon (thicker air) and gone once it has set. Lit area is roughly
 * what a photograph sees, so a half moon gives about half a full moon's light.
 */
export function moonlight(m: Pick<MoonState, 'altitude' | 'illuminated'>): number {
  const t = Math.min(1, Math.max(0, (m.altitude + 1) / 9));
  const rise = t * t * (3 - 2 * t);
  return m.illuminated * rise;
}
