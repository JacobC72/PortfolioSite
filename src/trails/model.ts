/**
 * The trail view's geometry and camera (BW-2, BW-3), without any graphics calls so Vitest can check
 * it. Space is in metres about the middle of the route: x east, y up (stretched), z south.
 */
import { heightAt, type Relief } from './terrain';

/** public/trails/<name>.json: parts of [east, north, GPS height, metres so far]. */
export interface Trail {
  segments: [number, number, number | null, number][][];
}

export interface Model {
  /** x, y, z of each ground point. */
  positions: Float32Array;
  normals: Float32Array;
  /** Metres from the route, and how far along the route the nearest part is. */
  near: Float32Array;
  indices: Uint32Array;
  /** One line piece each: x, y, z, metres along, at its start and then at its end. */
  route: Float32Array;
  /** The route's length on the map, metres. */
  length: number;
  /** The heading to open on (see openingHeading). */
  heading: number;
}

/** The relief is drawn this far from the route, fading out over the second half. */
export const REACH = 1000;
/** Longest piece of route drawn straight, so the line follows the ground. */
const PIECE = 40;

/** For every ground point, the distance to the route and the place along it that is nearest: two
 * sweeps passing each point's nearest route point to its neighbours. */
function nearness(r: Relief, points: { east: number; north: number; along: number }[]): Float32Array {
  const owner = new Int32Array(r.cols * r.rows).fill(-1);
  const dist = new Float32Array(r.cols * r.rows).fill(1e6);
  const claim = (i: number, j: number, p: number) => {
    const at = points[p];
    if (!at || i < 0 || j < 0 || i >= r.cols || j >= r.rows) return;
    const d = Math.hypot(r.east0 + i * r.cell - at.east, r.north0 + j * r.cell - at.north);
    const k = j * r.cols + i;
    if (d < (dist[k] ?? 0)) {
      dist[k] = d;
      owner[k] = p;
    }
  };
  points.forEach((at, p) => {
    const i = Math.floor((at.east - r.east0) / r.cell);
    const j = Math.floor((at.north - r.north0) / r.cell);
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) claim(i + di, j + dj, p);
  });
  const sweep = (from: number, to: number, step: 1 | -1) => {
    for (let k = from; k !== to; k += step) {
      const i = k % r.cols;
      const j = (k - i) / r.cols;
      for (const [di, dj] of [[-step, 0], [-1, -step], [0, -step], [1, -step]] as const) {
        const [a, b] = [i + di, j + dj];
        if (a >= 0 && b >= 0 && a < r.cols && b < r.rows) claim(i, j, owner[b * r.cols + a] ?? -1);
      }
    }
  };
  sweep(0, owner.length, 1);
  sweep(owner.length - 1, -1, -1);
  const near = new Float32Array(owner.length * 2);
  for (let k = 0; k < owner.length; k++) {
    near[2 * k] = dist[k] ?? 0;
    near[2 * k + 1] = points[owner[k] ?? -1]?.along ?? 0;
  }
  return near;
}

/** The heading to open on, within a quarter turn of north: across the route's longest direction, or for
 * a long, thin route (Betws-y-Coed to Snowdon) the one that brings the camera closest, a diagonal. */
function openingHeading(points: { east: number; north: number }[], route: Float32Array, east: number, north: number): number {
  let [xx, yy, xy] = [0, 0, 0];
  for (const p of points) {
    xx += (p.east - east) ** 2;
    yy += (p.north - north) ** 2;
    xy += (p.east - east) * (p.north - north);
  }
  const spread = Math.hypot(xx - yy, 2 * xy);
  const thin = xx + yy > 0 && (xx + yy - spread) / (xx + yy + spread) < 0.12;
  if (!thin) return -0.5 * Math.atan2(2 * xy, xx - yy);
  let best = { heading: 0, back: Infinity };
  // From north outwards, so of two equal views the one nearer north wins.
  for (let deg = 0; deg <= 90; deg += 5) {
    for (const heading of [(deg * Math.PI) / 180, (-deg * Math.PI) / 180]) {
      const back = cameraMatrix(route, heading, 4 / 3)[15] ?? Infinity;
      if (back < best.back * 0.995) best = { heading, back };
    }
  }
  return best.heading;
}

/** Heights are multiplied by `stretch` (the caption says so). The route lies on the OS ground, not
 * at its GPS heights, which would leave it floating or buried. */
export function buildModel(r: Relief, trail: Trail, stretch: number): Model {
  const parts = trail.segments.map((s) =>
    s.flatMap(([east, north, , along], i) => {
      const before = s[i - 1];
      if (!before) return [{ east, north, along }];
      const n = Math.max(1, Math.ceil(Math.hypot(east - before[0], north - before[1]) / PIECE));
      return Array.from({ length: n }, (_, k) => {
        const t = (k + 1) / n;
        const mix = (a: number, b: number) => a + (b - a) * t;
        return { east: mix(before[0], east), north: mix(before[1], north), along: mix(before[3], along) };
      });
    }),
  );
  const points = parts.flat();
  const middle = (v: number[]) => (v.reduce((a, b) => Math.min(a, b)) + v.reduce((a, b) => Math.max(a, b))) / 2;
  const east = middle(points.map((p) => p.east));
  const north = middle(points.map((p) => p.north));
  const base = middle(points.map((p) => heightAt(r, p.east, p.north)));

  const count = r.cols * r.rows;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const h = (i: number, j: number) => (r.heights[Math.min(r.rows - 1, Math.max(0, j)) * r.cols + Math.min(r.cols - 1, Math.max(0, i))] ?? 0) * stretch;
  for (let k = 0; k < count; k++) {
    const i = k % r.cols;
    const j = (k - i) / r.cols;
    positions.set([r.east0 + i * r.cell - east, h(i, j) - base * stretch, north - r.north0 - j * r.cell], k * 3);
    const nx = (h(i - 1, j) - h(i + 1, j)) / (2 * r.cell);
    const nz = (h(i, j + 1) - h(i, j - 1)) / (2 * r.cell);
    const len = Math.hypot(nx, 1, nz);
    normals.set([nx / len, 1 / len, nz / len], k * 3);
  }

  const near = nearness(r, points);
  const indices: number[] = [];
  for (let j = 0; j < r.rows - 1; j++) {
    for (let i = 0; i < r.cols - 1; i++) {
      const a = j * r.cols + i;
      const quad = [a, a + 1, a + r.cols, a + r.cols + 1] as const;
      if (quad.every((k) => (near[2 * k] ?? 0) >= REACH)) continue;
      indices.push(quad[0], quad[1], quad[2], quad[1], quad[3], quad[2]);
    }
  }

  const place = (p: { east: number; north: number; along: number }) => [
    p.east - east,
    (heightAt(r, p.east, p.north) - base) * stretch,
    north - p.north,
    p.along,
  ];
  // Parts are separate: nothing is drawn across a gap (a private place).
  const route = Float32Array.from(parts.flatMap((s) => s.slice(1).flatMap((p, i) => [...place(s[i] ?? p), ...place(p)])));
  return {
    positions,
    normals,
    near,
    indices: Uint32Array.from(indices),
    route,
    length: points.at(-1)?.along ?? 0,
    heading: openingHeading(points, route, east, north),
  };
}

/** Half the frame's height at a distance of 1: a long lens, so the relief looks like a model. */
const TAN = Math.tan((28 / 2) * (Math.PI / 180));
/** How far the camera looks down. */
const PITCH = 36 * (Math.PI / 180);
/** How much of the frame the route may fill. */
const FILL = 0.84;

/** The matrix (column by column) that looks at the model's middle along `heading`, from just far
 * enough back that the whole route is in the frame. */
export function cameraMatrix(route: Float32Array, heading: number, aspect: number): Float32Array {
  const [sh, ch, sp, cp] = [Math.sin(heading), Math.cos(heading), Math.sin(PITCH), Math.cos(PITCH)];
  const right = [ch, 0, sh] as const;
  const up = [sh * sp, cp, -ch * sp] as const;
  const ahead = [sh * cp, -sp, -ch * cp] as const;
  const tanX = TAN * aspect;
  let back = 0;
  for (let k = 0; k < route.length; k += 4) {
    const p = [route[k] ?? 0, route[k + 1] ?? 0, route[k + 2] ?? 0] as const;
    const dot = (v: readonly [number, number, number]) => v[0] * p[0] + v[1] * p[1] + v[2] * p[2];
    back = Math.max(back, Math.max(Math.abs(dot(right)) / tanX, Math.abs(dot(up)) / TAN) / FILL - dot(ahead));
  }
  const near = back * 0.05;
  const far = back * 4;
  const a = (far + near) / (far - near);
  const b = (-2 * far * near) / (far - near);
  const m = new Float32Array(16);
  for (let i = 0; i < 3; i++) {
    m[i * 4] = (right[i] ?? 0) / tanX;
    m[i * 4 + 1] = (up[i] ?? 0) / TAN;
    m[i * 4 + 2] = (ahead[i] ?? 0) * a;
    m[i * 4 + 3] = ahead[i] ?? 0;
  }
  m[14] = back * a + b;
  m[15] = back;
  return m;
}

/** Seconds: the finished trail dims to a faint line, then lights up from its start (BW-3). */
export const DIM = 0.6;
export const DRAW = 4;

/** `head`: how much of the route is lit, 0 to 1. `rest`: how bright the part ahead still is. */
export function drawing(t: number): { head: number; rest: number; done: boolean } {
  const u = Math.min(1, Math.max(0, (t - DIM) / DRAW));
  return { head: u * u * (3 - 2 * u), rest: Math.max(0, 1 - t / DIM), done: u === 1 };
}
