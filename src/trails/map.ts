/**
 * A route as SVG paths over its flat map (BW-2). Pure, and run at build time: the page gets only the
 * finished paths. The map and the square of the OS grid it covers come from scripts/data/maps.py.
 */

/** src/trails/routes/<name>.json: parts of [east, north, GPS height, metres so far]. */
export interface Trail {
  segments: [number, number, number | null, number][][];
}

/** The map picture's size, which is also the drawing's coordinate system. */
export const MAP_WIDTH = 1600;
export const MAP_HEIGHT = 1200;

/** The map's top left corner on the OS grid and its width, all in metres. */
export interface MapFrame {
  west: number;
  north: number;
  metres: number;
}

export interface RoutePart {
  d: string;
  /** Where this part starts and how long it is, as shares of the whole route (it draws in turn). */
  from: number;
  share: number;
}

export interface MapRoute {
  parts: RoutePart[];
  start: [number, number];
  end: [number, number];
}

type Point = [number, number];

export function mapRoute(trail: Trail, frame: MapFrame): MapRoute {
  const k = MAP_WIDTH / frame.metres;
  const lines = trail.segments.map((s) => thin(s.map(([e, n]): Point => [(e - frame.west) * k, (frame.north - n) * k]), 0.8));
  const lengths = lines.map((l) => l.reduce((sum, p, i) => sum + distance(p, l[i - 1] ?? p), 0));
  const total = lengths.reduce((a, b) => a + b, 0) || 1;
  let along = 0;
  const parts = lines.map((l, i) => {
    const share = (lengths[i] ?? 0) / total;
    const part = { d: 'M' + l.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L'), from: along, share };
    along += share;
    return part;
  });
  return { parts, start: lines[0]?.[0] ?? [0, 0], end: lines.at(-1)?.at(-1) ?? [0, 0] };
}

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Leaves out points nearer than `least` to the last one kept: they can't be seen. */
function thin(points: Point[], least: number): Point[] {
  const kept: Point[] = [];
  points.forEach((p, i) => {
    const last = kept.at(-1);
    if (!last || i === points.length - 1 || distance(p, last) >= least) kept.push(p);
  });
  return kept;
}
