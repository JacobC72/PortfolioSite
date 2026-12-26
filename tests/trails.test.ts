/** The trail view's data and maths (BW-2, BW-3); the view itself is tested in the browser. */
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { encodeRelief, windowFor } from '../scripts/data/activities/relief.mjs';
import { buildModel, cameraMatrix, DIM, DRAW, drawing, REACH } from '../src/trails/model';
import { decodeRelief, heightAt } from '../src/trails/terrain';
import type { Trail } from '../src/trails/model';

const DIR = 'public/trails';
const names = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace('.json', ''));
const readTrail = (name: string) => JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8')) as Trail;
const readRelief = (name: string) => decodeRelief(Uint8Array.from(readFileSync(`${DIR}/${name}.bin`)).buffer);

describe('a trail relief file', () => {
  const at = { east0: 260000, north0: 354000 };
  const grid = (f: (i: number, j: number) => number) => ({
    cols: 6,
    rows: 5,
    heights: Float32Array.from({ length: 30 }, (_, k) => f(k % 6, Math.floor(k / 6))),
  });

  it('comes back as it went in, to a quarter of a metre on gentle ground', () => {
    const g = grid((i, j) => 100 + 3.25 * i - 2.5 * j + (i * j) / 2);
    const out = encodeRelief(at, g);
    expect(out?.steps).toBe(4);
    const r = decodeRelief(out?.bytes.buffer as ArrayBuffer);
    expect(r).toMatchObject({ ...at, cols: 6, rows: 5, cell: 50 });
    expect([...r.heights]).toEqual([...g.heights]);
  });

  it('uses coarser steps for a cliff, and gives up rather than wrap round', () => {
    const cliff = (m: number) => encodeRelief(at, grid((i, j) => (i === 3 && j === 2 ? m : 0)));
    const out = cliff(60);
    expect(out?.steps).toBe(2);
    expect(decodeRelief(out?.bytes.buffer as ArrayBuffer).heights[2 * 6 + 3]).toBe(60);
    expect(cliff(400)).toBeNull();
  });

  it('refuses a file of the wrong length', () => {
    const { bytes } = encodeRelief(at, grid(() => 1)) ?? { bytes: new Uint8Array(0) };
    expect(() => decodeRelief(bytes.slice(0, -1).buffer)).toThrow(/Not a trail relief/);
  });

  it('gives the height between points, and the edge height outside', () => {
    const r = decodeRelief(encodeRelief(at, grid((i, j) => 10 * i + j))?.bytes.buffer as ArrayBuffer);
    expect(heightAt(r, 260075, 354050)).toBeCloseTo(16);
    expect(heightAt(r, 260000, 354025)).toBeCloseTo(0.5);
    expect(heightAt(r, 0, 354000)).toBe(0);
    expect(heightAt(r, 999999, 999999)).toBe(54);
  });
});

describe('the committed trails', () => {
  it.each(names)('%s has its relief: right place, margin all round, within 60 KB', (name) => {
    const trail = readTrail(name);
    const r = readRelief(name);
    const w = windowFor(trail, 1000);
    expect([r.east0, r.north0, r.cols, r.rows]).toEqual([w.east0, w.north0, (w.east1 - w.east0) / 50, (w.north1 - w.north0) / 50]);
    // The GPS heights are of the same ground: the middle of the differences is small.
    const off = trail.segments.flat().map(([e, n, h]) => Math.abs((h ?? 0) - heightAt(r, e, n))).sort((a, b) => a - b);
    expect(off[Math.floor(off.length / 2)]).toBeLessThan(15);
    const bytes = readFileSync(`${DIR}/${name}.bin`).length + gzipSync(readFileSync(`${DIR}/${name}.json`)).length;
    expect(bytes / 1024).toBeLessThan(60);
  });
});

describe('the model', () => {
  /** Where a point lands in the frame, -1 to 1 each way. */
  const project = (m: Float32Array, p: ArrayLike<number>) => {
    const row = (r: number) => (m[r] ?? 0) * (p[0] ?? 0) + (m[r + 4] ?? 0) * (p[1] ?? 0) + (m[r + 8] ?? 0) * (p[2] ?? 0) + (m[r + 12] ?? 0);
    return { x: row(0) / row(3), y: row(1) / row(3), z: row(2) / row(3), w: row(3) };
  };

  it.each(names)('%s: the whole route stays in the frame however it is turned', (name) => {
    const model = buildModel(readRelief(name), readTrail(name), 1.5);
    expect(Math.abs(model.heading)).toBeLessThanOrEqual(Math.PI / 2 + 1e-6);
    for (let turn = 0; turn < 8; turn++) {
      const m = cameraMatrix(model.route, model.heading + (turn * Math.PI) / 4, 4 / 3);
      let most = 0;
      for (let k = 0; k < model.route.length; k += 4) {
        const at = project(m, model.route.subarray(k, k + 3));
        expect(at.w).toBeGreaterThan(0);
        expect(Math.abs(at.z)).toBeLessThan(1);
        most = Math.max(most, Math.abs(at.x), Math.abs(at.y));
      }
      expect(most).toBeLessThan(0.9);
      expect(most).toBeGreaterThan(0.6);
    }
  });

  const flat = decodeRelief(
    encodeRelief({ east0: 260000, north0: 354000 }, { cols: 80, rows: 80, heights: new Float32Array(6400).fill(100) })?.bytes.buffer as ArrayBuffer,
  );

  it('looks north with east on the right, for a route running west to east', () => {
    const model = buildModel(flat, { segments: [[[261000, 355500, null, 0], [263000, 356000, null, 1000], [263000, 356600, null, 2000], [261000, 356300, null, 3000]]] }, 1);
    expect(Math.abs(model.heading)).toBeLessThan(0.4);
    const m = cameraMatrix(model.route, 0, 4 / 3);
    expect(project(m, [1000, 0, 0]).x).toBeGreaterThan(0.1);
    // North (negative z) is further away, so higher up the frame.
    expect(project(m, [0, 0, -500]).y).toBeGreaterThan(0.1);
  });

  it('never joins the parts either side of a private place', () => {
    const model = buildModel(flat, { segments: [[[261000, 356000, null, 0], [261500, 356000, null, 500]], [[262500, 356000, null, 500], [263000, 356000, null, 1000]]] }, 1);
    let longest = 0;
    for (let k = 0; k < model.route.length; k += 8) longest = Math.max(longest, Math.abs((model.route[k + 4] ?? 0) - (model.route[k] ?? 0)));
    expect(longest).toBeLessThanOrEqual(40);
    expect(model.length).toBe(1000);
  });

  it('finds the distance to the route to within a cell', () => {
    const model = buildModel(flat, { segments: [[[261000, 356000, null, 0], [263000, 356000, null, 2000]]] }, 1);
    // 600 m north of the route's middle: column 40, row 52.
    const k = 52 * 80 + 40;
    expect(Math.abs((model.near[2 * k] ?? 0) - 600)).toBeLessThan(50);
    expect(Math.abs((model.near[2 * k + 1] ?? 0) - 1000)).toBeLessThan(60);
    expect(model.near[0]).toBeGreaterThan(REACH);
  });
});

describe('drawing the route (BW-3)', () => {
  it('dims the finished trail, then lights it from the start, once', () => {
    expect(drawing(0)).toEqual({ head: 0, rest: 1, done: false });
    expect(drawing(DIM)).toEqual({ head: 0, rest: 0, done: false });
    expect(drawing(DIM + DRAW / 2).head).toBeCloseTo(0.5);
    expect(drawing(DIM + DRAW + 0.01)).toEqual({ head: 1, rest: 0, done: true });
    // Reduced motion starts here.
    expect(drawing(Infinity)).toEqual({ head: 1, rest: 0, done: true });
  });
});
