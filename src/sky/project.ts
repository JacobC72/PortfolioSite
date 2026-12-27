/**
 * Square-to-quad projection, shared by the signpost's text (LS-6) and the constellation layer
 * (SN-2, stage 2). The scene reports where a flat region of the world lands on screen as four
 * corners (top left, top right, bottom right, bottom left, in CSS pixels); these maps carry points
 * between the region's own fractions (u, v in 0..1) and the screen. A projective map (Heckbert's
 * square-to-quad), so things follow the region's perspective exactly. No three.js here.
 */

/** A quad as [x0, y0, x1, y1, x2, y2, x3, y3]: top left, top right, bottom right, bottom left. */
export type Quad = readonly number[];

/** The coefficients of the unit square → quad map: x = (a·u + b·v + c) / (g·u + k·v + 1), y likewise with d, e, f. */
function coefficients(quad: Quad) {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = quad;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  let g = 0;
  let k = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    k = (dx1 * sy - sx * dy1) / den;
  }
  return { a: x1 - x0 + g * x1, b: x3 - x0 + k * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + k * y3, f: y0, g, k };
}

/**
 * CSS `matrix3d` (column-major, 16 numbers) mapping a `w` × `h` box, with transform-origin at its
 * top left, onto `quad`, given in the box's own coordinates.
 */
export function quadTransform(w: number, h: number, quad: Quad): number[] {
  const { a, b, c, d, e, f, g, k } = coefficients(quad);
  // Box → unit square: u = x / w, v = y / h.
  return [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, c, f, 0, 1];
}

/** Where the region's point (u, v) lands on screen. */
export function mapPoint(quad: Quad, u: number, v: number): [number, number] {
  const { a, b, c, d, e, f, g, k } = coefficients(quad);
  const w = g * u + k * v + 1;
  return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
}

/** The inverse: which point of the region is under the screen point (x, y). */
export function unmapPoint(quad: Quad, x: number, y: number): [number, number] {
  const { a, b, c, d, e, f, g, k } = coefficients(quad);
  // Solve x·(g·u + k·v + 1) = a·u + b·v + c (and likewise y) for u, v: two linear equations.
  const p = a - g * x;
  const q = b - k * x;
  const r = d - g * y;
  const s = e - k * y;
  const den = p * s - q * r;
  return [((x - c) * s - q * (y - f)) / den, (p * (y - f) - (x - c) * r) / den];
}

/** A point in the camera's frame (it looks down −z). */
export type Corner = readonly [number, number, number];
/** Sky region → screen, row by row: (u, v, 1) → (x·w, y·w, w), with w > 0 in front of the camera. */
export type SkyMap = readonly number[];

/**
 * The map of a flat region of the world to the screen, from three of its corners in the camera's
 * frame (top left, top right, bottom left). Unlike four screen corners, it holds when the camera has
 * turned so far that some of the region is behind it (the fly-to to a star at the edge, SN-3).
 * `px`, `py`: the projection's scales.
 */
export function skyMap(tl: Corner, tr: Corner, bl: Corner, px: number, py: number, width: number, height: number): SkyMap {
  const row = (f: (c: Corner) => number) => [f(tr) - f(tl), f(bl) - f(tl), f(tl)];
  return [
    ...row(([x, , z]) => ((x * px - z) * width) / 2),
    ...row(([, y, z]) => ((-y * py - z) * height) / 2),
    ...row(([, , z]) => -z),
  ];
}

/** In front of the camera by at least this share of the region's distance. */
const IN_FRONT = 0.02;

function project(m: SkyMap, u: number, v: number): [number, number, number] {
  const at = (i: number) => (m[i] ?? 0) * u + (m[i + 1] ?? 0) * v + (m[i + 2] ?? 0);
  return [at(0), at(3), at(6)];
}

/** How near the camera's plane counts as behind, in the map's own units. */
function limit(m: SkyMap): number {
  return IN_FRONT * Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([u = 0, v = 0]) => project(m, u, v)[2]));
}

/** Where the region's point (u, v) lands on screen, or null when it is behind the camera. */
export function mapSky(m: SkyMap, u: number, v: number): [number, number] | null {
  const [x, y, w] = project(m, u, v);
  return w > limit(m) ? [x / w, y / w] : null;
}

/** A line of the region on screen, cut where it passes behind the camera; null when all of it is. */
export function mapSkyLine(m: SkyMap, u1: number, v1: number, u2: number, v2: number): [number, number, number, number] | null {
  let a = project(m, u1, v1);
  let b = project(m, u2, v2);
  const near = limit(m);
  if (a[2] <= near && b[2] <= near) return null;
  const cut = (from: typeof a, to: typeof a): typeof a => {
    const t = (near - from[2]) / (to[2] - from[2]);
    return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, near];
  };
  if (a[2] < near) a = cut(a, b);
  else if (b[2] < near) b = cut(b, a);
  return [a[0] / a[2], a[1] / a[2], b[0] / b[2], b[1] / b[2]];
}
