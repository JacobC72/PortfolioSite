// The relief round a published trail (BW-2): which window of the OS grid to crop, and the one byte per
// point encoding that src/trails/terrain.ts reads back.

const CELL = 50;

/**
 * The window round a trail, `margin` metres past it on every side. It comes from the published
 * (already trimmed) trail, so its edges say nothing more about where the activity started.
 * @param {{ segments: (number | null)[][][] }} trail @param {number} margin
 */
export function windowFor(trail, margin) {
  const points = trail.segments.flat();
  const east = points.map((p) => p[0] ?? 0);
  const north = points.map((p) => p[1] ?? 0);
  const down = (/** @type {number} */ v) => Math.floor(v / CELL) * CELL;
  return {
    east0: down(Math.min(...east) - margin),
    east1: down(Math.max(...east) + margin) + 2 * CELL,
    north0: down(Math.min(...north) - margin),
    north1: down(Math.max(...north) + margin) + 2 * CELL,
  };
}

/**
 * Tries the finest height steps first (0.25 m), so flat ground isn't drawn as terraces, and coarser
 * ones where a cliff doesn't fit in a byte. Null if even 1 m steps don't fit.
 * @param {{ east0: number, north0: number }} w @param {{ cols: number, rows: number, heights: Float32Array }} grid
 */
export function encodeRelief(w, { cols, rows, heights }) {
  for (const steps of [4, 2, 1]) {
    const h = Int32Array.from(heights, (v) => Math.round(v * steps));
    const bytes = new Uint8Array(20 + h.length);
    const head = new DataView(bytes.buffer);
    head.setInt32(0, w.east0, true);
    head.setInt32(4, w.north0, true);
    head.setUint16(8, cols, true);
    head.setUint16(10, rows, true);
    head.setUint16(12, CELL, true);
    head.setUint16(14, steps, true);
    head.setInt32(16, h[0] ?? 0, true);
    let fits = true;
    for (let k = 1; k < h.length && fits; k++) {
      const west = h[k - 1] ?? 0;
      const south = h[k - cols] ?? 0;
      const predicted = k < cols ? west : k % cols === 0 ? south : west + south - (h[k - cols - 1] ?? 0);
      const off = (h[k] ?? 0) - predicted;
      fits = off >= -128 && off <= 127;
      head.setInt8(20 + k, off);
    }
    if (fits) return { bytes, steps };
  }
  return null;
}
