/**
 * The scene's world frame, the camera's ground and the lakes. Also decodes the 50 m height grid
 * (scripts/data/terrain/, written by terrain.mjs), which the site itself no longer loads: the tests
 * check the numbers below against it. Pure: no three.js, so Vitest can test it directly.
 *
 * World frame: metres, x = east, y = height above sea level, z = south (three.js looks
 * down -z, so -z is grid north). The origin is WORLD_ORIGIN on the OS National Grid.
 */

export interface TerrainMeta {
  east0: number;
  north0: number;
  cell: number;
  cols: number;
  rows: number;
  heightScale: number;
  lakes: { id: number; name: string; level: number; cells: number }[];
}

export interface Terrain {
  meta: TerrainMeta;
  /** Heights in metres, row-major, row 0 = southernmost. Cell centres (not corners). */
  heights: Float32Array;
  /** 0 = land, otherwise the lake id from meta.lakes. */
  mask: Uint8Array;
}

/** Near the east end of Llyn Llydaw (SH 635 545). */
export const WORLD_ORIGIN = { east: 263500, north: 354500 } as const;

/** Height of the ground under the fixed camera (both compositions), metres. */
export const CAMERA_GROUND = 705.175;

/** The lakes: water level, and the box each lies in (OS grid metres). */
export const LAKES = [
  { name: 'Llyn Llydaw', level: 428.8, east0: 262150, east1: 263450, north0: 353850, north1: 354850 },
  { name: 'Glaslyn', level: 599.6, east0: 261450, east1: 261950, north0: 354450, north1: 354750 },
] as const;

export function decodeTerrain(buffer: ArrayBuffer, meta: TerrainMeta): Terrain {
  const n = meta.cols * meta.rows;
  if (buffer.byteLength !== n * 3) {
    throw new Error(`terrain.bin is ${buffer.byteLength} bytes, expected ${n * 3}`);
  }
  const dm = new Int16Array(buffer, 0, n);
  const heights = new Float32Array(n);
  for (let k = 0; k < n; k++) heights[k] = (dm[k] ?? 0) * meta.heightScale;
  const mask = new Uint8Array(buffer, n * 2, n);
  return { meta, heights, mask };
}

/** Grid easting/northing → world x/z. */
export function gridToWorld(east: number, north: number): { x: number; z: number } {
  return { x: east - WORLD_ORIGIN.east, z: -(north - WORLD_ORIGIN.north) };
}

/** Bilinear height in metres at a grid position, clamped to the window. */
export function heightAt(t: Terrain, east: number, north: number): number {
  const { east0, north0, cell, cols, rows } = t.meta;
  // Cell (i, j) covers [east0 + i·cell, +cell); its value sits at the centre.
  const fx = Math.min(cols - 1, Math.max(0, (east - east0) / cell - 0.5));
  const fy = Math.min(rows - 1, Math.max(0, (north - north0) / cell - 0.5));
  const i = Math.min(cols - 2, Math.floor(fx));
  const j = Math.min(rows - 2, Math.floor(fy));
  const u = fx - i;
  const v = fy - j;
  const h = (ii: number, jj: number) => t.heights[jj * cols + ii] ?? 0;
  return (
    h(i, j) * (1 - u) * (1 - v) + h(i + 1, j) * u * (1 - v) + h(i, j + 1) * (1 - u) * v + h(i + 1, j + 1) * u * v
  );
}
