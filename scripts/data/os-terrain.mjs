// Reads windows of OS Terrain 50 (the GB ASCII grid that `npm run data:terrain` downloads), for the
// scene's terrain (terrain.mjs) and the trails' relief (trails.mjs).
// Contains OS data © Crown copyright and database right 2026 (Open Government Licence v3).
import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { tileOf } from './activities/grid.mjs';

export const RAW = 'data/raw/terr50_gagg_gb.zip';
export const CELL = 50;

/** OS grid metres, multiples of CELL. @typedef {{ east0: number, east1: number, north0: number, north1: number }} Window */

/** Parses an Esri ASCII grid (north row first). @param {string} text */
export function parseAsc(text) {
  const lines = text.split(/\r?\n/);
  /** @type {Record<string, number>} */
  const head = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const m = /^([a-z_]+)\s+(-?[\d.]+)/i.exec(lines[i] ?? '');
    if (!m) break;
    head[(m[1] ?? '').toLowerCase()] = Number(m[2]);
  }
  const { ncols = 0, nrows = 0, xllcorner = 0, yllcorner = 0, cellsize = 0 } = head;
  const values = new Float32Array(ncols * nrows);
  let k = 0;
  for (; i < lines.length && k < values.length; i++) {
    for (const v of (lines[i] ?? '').trim().split(/\s+/)) if (v) values[k++] = Number(v);
  }
  if (k !== values.length) throw new Error(`Grid has ${k} values, expected ${values.length}`);
  return { ncols, nrows, x0: xllcorner, y0: yllcorner, cell: cellsize, values };
}

/** The 10 km tiles a window touches, e.g. "sh65". @param {Window} w */
export function tilesFor(w) {
  const names = [];
  for (let e = Math.floor(w.east0 / 10000); e < Math.ceil(w.east1 / 10000); e++) {
    for (let n = Math.floor(w.north0 / 10000); n < Math.ceil(w.north1 / 10000); n++) {
      const name = tileOf(e * 10000, n * 10000);
      if (!name) throw new Error('Window leaves the OS grid');
      names.push(name);
    }
  }
  return names;
}

/** Heights in metres, row-major from the south-west corner (row 0 = southernmost). @param {Window} w */
export async function readWindow(w) {
  const tiles = tilesFor(w);
  const outer = unzipSync(new Uint8Array(await readFile(RAW)), {
    filter: (f) => tiles.some((t) => f.name.toLowerCase().includes(`/${t}_`)) && f.name.endsWith('.zip'),
  });
  const cols = (w.east1 - w.east0) / CELL;
  const rows = (w.north1 - w.north0) / CELL;
  const heights = new Float32Array(cols * rows).fill(Number.NaN);
  for (const [name, zipBytes] of Object.entries(outer)) {
    const inner = unzipSync(zipBytes, { filter: (f) => f.name.toLowerCase().endsWith('.asc') });
    for (const asc of Object.values(inner)) {
      const g = parseAsc(strFromU8(asc));
      if (g.cell !== CELL) throw new Error(`${name}: cell size ${g.cell}, expected ${CELL}`);
      for (let r = 0; r < g.nrows; r++) {
        // ASCII grids list the northern row first.
        const j = (g.y0 + (g.nrows - 1 - r) * CELL - w.north0) / CELL;
        if (j < 0 || j >= rows) continue;
        for (let c = 0; c < g.ncols; c++) {
          const i = (g.x0 + c * CELL - w.east0) / CELL;
          if (i < 0 || i >= cols) continue;
          heights[j * cols + i] = g.values[r * g.ncols + c] ?? Number.NaN;
        }
      }
    }
  }
  const missing = heights.filter(Number.isNaN).length;
  if (missing) throw new Error(`${missing} cells missing: a tile was not found in the archive`);
  return { tiles, cols, rows, heights };
}
