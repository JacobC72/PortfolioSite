// Builds public/scene/terrain.bin and terrain.json from OS Terrain 50 (LS-2).
//
// Downloads the GB ASCII grid once into data/raw/ (162 MB, gitignored), checks its MD5,
// extracts only the 10 km tiles around Yr Wyddfa, crops a window, and writes:
//   terrain.bin: Int16 heights in decimetres, row-major from the south-west corner
//                (row 0 = southernmost), followed by a Uint8 lake mask of the same size.
//   terrain.json: the grid's origin, size and cell size, and the lake levels.
// Contains OS data © Crown copyright and database right 2026 (Open Government Licence v3).
//
// Usage: npm run data:terrain
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

const PRODUCT = 'https://api.os.uk/downloads/v1/products/Terrain50/downloads';
const FORMAT = 'ASCII Grid and GML (Grid)';
const RAW = 'data/raw/terr50_gagg_gb.zip';
const OUT = 'public/scene';

// Crop window in OS grid metres (cell corners). The camera stands near SH 635 545 looking
// west, so the window reaches 19 km west (Nantlle ridge and beyond) and 8 km either side.
const WINDOW = { east0: 244000, east1: 268000, north0: 346000, north1: 362000 };
const CELL = 50;

// Lakes: a point inside each, flood-filled across cells at the same flattened level.
// Grid references: Llydaw SH 631 544, Glaslyn SH 616 546.
const LAKES = [
  { id: 1, name: 'Llyn Llydaw', east: 263100, north: 354400 },
  { id: 2, name: 'Glaslyn', east: 261600, north: 354600 },
];

/** OS 10 km tile names covering the window, e.g. "sh65". */
function tilesFor(w) {
  const names = [];
  for (let e = Math.floor(w.east0 / 10000); e < Math.ceil(w.east1 / 10000); e++) {
    for (let n = Math.floor(w.north0 / 10000); n < Math.ceil(w.north1 / 10000); n++) {
      // SH square: easting 200-300 km, northing 300-400 km.
      if (e < 20 || e > 29 || n < 30 || n > 39) throw new Error('Window leaves the SH square');
      names.push(`sh${e - 20}${n - 30}`);
    }
  }
  return names;
}

async function download() {
  if (existsSync(RAW)) return;
  const list = await (await fetch(PRODUCT)).json();
  const entry = list.find((d) => d.format === FORMAT && d.area === 'GB');
  if (!entry) {
    throw new Error(
      `No "${FORMAT}" download listed at ${PRODUCT}. Download Terrain 50 ASCII Grid manually to ${RAW}.`,
    );
  }
  console.log(`Downloading ${entry.fileName} (${(entry.size / 1e6).toFixed(0)} MB)…`);
  const bytes = new Uint8Array(await (await fetch(entry.url)).arrayBuffer());
  const md5 = createHash('md5').update(bytes).digest('hex');
  if (md5 !== entry.md5) throw new Error(`MD5 mismatch: got ${md5}, expected ${entry.md5}`);
  await mkdir('data/raw', { recursive: true });
  await writeFile(RAW, bytes);
}

/** Parses an Esri ASCII grid into { ncols, nrows, x0, y0, cell, values (north row first) }. */
function parseAsc(text) {
  const lines = text.split(/\r?\n/);
  const head = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const m = /^([a-z_]+)\s+(-?[\d.]+)/i.exec(lines[i]);
    if (!m) break;
    head[m[1].toLowerCase()] = Number(m[2]);
  }
  const values = new Float32Array(head.ncols * head.nrows);
  let k = 0;
  for (; i < lines.length && k < values.length; i++) {
    for (const v of lines[i].trim().split(/\s+/)) if (v) values[k++] = Number(v);
  }
  if (k !== values.length) throw new Error(`Grid has ${k} values, expected ${values.length}`);
  return { ncols: head.ncols, nrows: head.nrows, x0: head.xllcorner, y0: head.yllcorner, cell: head.cellsize, values };
}

async function main() {
  await download();
  const tiles = tilesFor(WINDOW);
  console.log(`Extracting tiles ${tiles.join(', ')}`);
  const outer = unzipSync(new Uint8Array(await readFile(RAW)), {
    filter: (f) => tiles.some((t) => f.name.toLowerCase().includes(`/${t}_`)) && f.name.endsWith('.zip'),
  });

  const cols = (WINDOW.east1 - WINDOW.east0) / CELL;
  const rows = (WINDOW.north1 - WINDOW.north0) / CELL;
  const heights = new Float32Array(cols * rows).fill(Number.NaN);

  for (const [name, zipBytes] of Object.entries(outer)) {
    const inner = unzipSync(zipBytes, { filter: (f) => f.name.toLowerCase().endsWith('.asc') });
    for (const asc of Object.values(inner)) {
      const g = parseAsc(strFromU8(asc));
      if (g.cell !== CELL) throw new Error(`${name}: cell size ${g.cell}, expected ${CELL}`);
      for (let r = 0; r < g.nrows; r++) {
        // ASCII grids list the northern row first.
        const north = g.y0 + (g.nrows - 1 - r) * CELL;
        const j = (north - WINDOW.north0) / CELL;
        if (j < 0 || j >= rows) continue;
        for (let c = 0; c < g.ncols; c++) {
          const i = (g.x0 + c * CELL - WINDOW.east0) / CELL;
          if (i < 0 || i >= cols) continue;
          heights[j * cols + i] = g.values[r * g.ncols + c];
        }
      }
    }
  }
  const missing = heights.filter(Number.isNaN).length;
  if (missing) throw new Error(`${missing} cells missing: a tile was not found in the archive`);

  // Lake masks: flood fill from the seed across 4-neighbours within 0.2 m of its level.
  const mask = new Uint8Array(cols * rows);
  const lakes = [];
  for (const lake of LAKES) {
    const i0 = Math.floor((lake.east - WINDOW.east0) / CELL);
    const j0 = Math.floor((lake.north - WINDOW.north0) / CELL);
    const level = heights[j0 * cols + i0];
    const stack = [j0 * cols + i0];
    let cells = 0;
    while (stack.length) {
      const k = stack.pop();
      if (mask[k] || Math.abs(heights[k] - level) > 0.2) continue;
      mask[k] = lake.id;
      cells++;
      const i = k % cols;
      const j = (k - i) / cols;
      if (i > 0) stack.push(k - 1);
      if (i < cols - 1) stack.push(k + 1);
      if (j > 0) stack.push(k - cols);
      if (j < rows - 1) stack.push(k + cols);
    }
    if (cells < 4 || cells > 2000) throw new Error(`${lake.name}: flood fill found ${cells} cells; check the seed`);
    lakes.push({ id: lake.id, name: lake.name, level: Math.round(level * 10) / 10, cells });
    console.log(`${lake.name}: level ${level.toFixed(1)} m, ${cells} cells (${((cells * CELL * CELL) / 1e6).toFixed(2)} km²)`);
  }

  const dm = new Int16Array(cols * rows);
  for (let k = 0; k < dm.length; k++) dm[k] = Math.round(heights[k] * 10);
  const bin = new Uint8Array(dm.byteLength + mask.byteLength);
  bin.set(new Uint8Array(dm.buffer), 0);
  bin.set(mask, dm.byteLength);

  let max = 0;
  let maxK = 0;
  for (let k = 0; k < heights.length; k++) if (heights[k] > max) [max, maxK] = [heights[k], k];
  const meta = {
    source: 'OS Terrain 50 (ASCII grid)',
    credit: 'Contains OS data © Crown copyright and database right 2026',
    licence: 'Open Government Licence v3.0',
    east0: WINDOW.east0,
    north0: WINDOW.north0,
    cell: CELL,
    cols,
    rows,
    heightScale: 0.1,
    lakes,
    highest: { metres: max, east: WINDOW.east0 + (maxK % cols) * CELL, north: WINDOW.north0 + Math.floor(maxK / cols) * CELL },
  };
  await mkdir(OUT, { recursive: true });
  await writeFile(`${OUT}/terrain.bin`, bin);
  await writeFile(`${OUT}/terrain.json`, `${JSON.stringify(meta, null, 2)}\n`);
  console.log(`terrain.bin: ${cols}×${rows}, ${(bin.byteLength / 1024).toFixed(0)} KB; highest ${max} m at ${meta.highest.east} E ${meta.highest.north} N`);
}

await main();
