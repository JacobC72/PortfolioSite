/**
 * A trail's relief (BW-2): the crop of OS Terrain 50 round its route, in public/trails/<name>.bin,
 * written by `npm run data:trails` (scripts/data/activities/relief.mjs has the encoder).
 *
 * A 20-byte little-endian header (east0, north0 as Int32; cols, rows, cell, steps per metre as
 * Uint16; the first height as Int32), then one signed byte per point, row by row from the
 * south-west: how far the height is from what its west, south and south-west neighbours predict.
 */
export interface Relief {
  east0: number;
  north0: number;
  cols: number;
  rows: number;
  /** Metres between points. */
  cell: number;
  /** Metres, row 0 southernmost. */
  heights: Float32Array;
}

export const HEADER_BYTES = 20;

export function decodeRelief(buffer: ArrayBuffer): Relief {
  const head = new DataView(buffer);
  const east0 = head.getInt32(0, true);
  const north0 = head.getInt32(4, true);
  const cols = head.getUint16(8, true);
  const rows = head.getUint16(10, true);
  const cell = head.getUint16(12, true);
  const steps = head.getUint16(14, true);
  if (cols * rows === 0 || buffer.byteLength !== HEADER_BYTES + cols * rows) throw new Error('Not a trail relief file');
  const off = new Int8Array(buffer, HEADER_BYTES);
  const h = new Int32Array(cols * rows);
  h[0] = head.getInt32(16, true);
  for (let k = 1; k < h.length; k++) {
    const i = k % cols;
    const west = h[k - 1] ?? 0;
    const south = h[k - cols] ?? 0;
    const predicted = k < cols ? west : i === 0 ? south : west + south - (h[k - cols - 1] ?? 0);
    h[k] = predicted + (off[k] ?? 0);
  }
  return { east0, north0, cols, rows, cell, heights: Float32Array.from(h, (v) => v / steps) };
}

/** The ground's height at a place, between its four nearest points; outside, the nearest edge's. */
export function heightAt(r: Relief, east: number, north: number): number {
  const x = Math.min(r.cols - 1, Math.max(0, (east - r.east0) / r.cell));
  const y = Math.min(r.rows - 1, Math.max(0, (north - r.north0) / r.cell));
  const i = Math.min(r.cols - 2, Math.floor(x));
  const j = Math.min(r.rows - 2, Math.floor(y));
  const [fx, fy] = [x - i, y - j];
  const at = (di: number, dj: number) => r.heights[(j + dj) * r.cols + i + di] ?? 0;
  return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}
