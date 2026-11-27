/**
 * The fly-to's aim (SN-3): how the camera turns so that a star lands on a chosen screen point at
 * the narrower field of view. Pure maths, no three.js, so Vitest can check it.
 *
 * The turn is the shortest one from the rest view (one rotation about one axis), not a new yaw
 * and pitch: looking up at 58–64°, a yaw-and-pitch aim swings the sky round by up to 100° for a
 * star near the zenith, so the constellations would spin. The shortest turn keeps them upright.
 *
 * Conventions match the scene: the camera turns yaw then pitch (Euler order YXZ); yaw is a compass
 * bearing (clockwise from north, which is −z), pitch is degrees above the horizon; the field of
 * view is vertical. Sky-region fractions (u, v) run 0→1 left to right and top to bottom across the
 * region that fills the screen when looking up at rest.
 */

const DEG = Math.PI / 180;

export type Vec = [number, number, number];

export interface Aim {
  /** Compass bearing, degrees. */
  yaw: number;
  /** Degrees above the horizon. */
  pitch: number;
  /** Vertical field of view, degrees. */
  fov: number;
}

export interface Turn {
  /** World-space unit axis and angle (radians) of the turn from the rest view. */
  axis: Vec;
  angle: number;
  /** Field of view once flown in, degrees. */
  fov: number;
}

/** A direction in the camera's frame for a point on screen (fractions) at a field of view. */
function screenRay(x: number, y: number, fov: number, aspect: number): Vec {
  const t = Math.tan((fov * DEG) / 2);
  return normalise([(2 * x - 1) * t * aspect, (1 - 2 * y) * t, -1]);
}

function normalise([x, y, z]: Vec): Vec {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Turns a camera-frame direction into the world for a camera at (yaw, pitch). */
export function toWorld([x, y, z]: Vec, yaw: number, pitch: number): Vec {
  const p = pitch * DEG;
  const a = -yaw * DEG;
  // Pitch about x, then yaw about y (three.js YXZ).
  const y1 = y * Math.cos(p) - z * Math.sin(p);
  const z1 = y * Math.sin(p) + z * Math.cos(p);
  return [x * Math.cos(a) + z1 * Math.sin(a), y1, -x * Math.sin(a) + z1 * Math.cos(a)];
}

/** The inverse of toWorld. */
export function toCamera([x, y, z]: Vec, yaw: number, pitch: number): Vec {
  const p = -pitch * DEG;
  const a = yaw * DEG;
  const x1 = x * Math.cos(a) + z * Math.sin(a);
  const z1 = -x * Math.sin(a) + z * Math.cos(a);
  return [x1, y * Math.cos(p) - z1 * Math.sin(p), y * Math.sin(p) + z1 * Math.cos(p)];
}

/** Rotates v about a unit axis by an angle (radians), Rodrigues' formula. */
export function rotate(v: Vec, axis: Vec, angle: number): Vec {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = cross(axis, v);
  const d = dot(axis, v) * (1 - c);
  return [v[0] * c + k[0] * s + axis[0] * d, v[1] * c + k[1] * s + axis[1] * d, v[2] * c + k[2] * s + axis[2] * d];
}

/** Where a camera-frame direction lands on screen (fractions), or null if behind the camera. */
export function project([x, y, z]: Vec, fov: number, aspect: number): [number, number] | null {
  if (z >= 0) return null;
  const t = Math.tan((fov * DEG) / 2);
  return [(x / -z / (t * aspect) + 1) / 2, (1 - y / -z / t) / 2];
}

/** The world direction of a point of the sky region. */
export function skyDirection(rest: Aim, aspect: number, u: number, v: number): Vec {
  return toWorld(screenRay(u, v, rest.fov, aspect), rest.yaw, rest.pitch);
}

/**
 * The turn that brings the star at (u, v) of the sky region to (x, y) on screen, with the field
 * of view narrowed by fovScale: the shortest rotation from where that screen point looks at rest
 * (at the narrower field) to the star.
 */
export function turnTo(rest: Aim, aspect: number, u: number, v: number, x: number, y: number, fovScale: number): Turn {
  const fov = rest.fov * fovScale;
  const from = toWorld(screenRay(x, y, fov, aspect), rest.yaw, rest.pitch);
  const to = skyDirection(rest, aspect, u, v);
  const c = cross(from, to);
  const s = Math.hypot(...c);
  const angle = Math.atan2(s, dot(from, to));
  // Already there (or, impossibly here, opposite): no turn.
  return { axis: s < 1e-12 ? [0, 1, 0] : [c[0] / s, c[1] / s, c[2] / s], angle: s < 1e-12 ? 0 : angle, fov };
}
