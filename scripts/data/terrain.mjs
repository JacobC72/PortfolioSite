// Builds scripts/data/terrain/terrain.bin and terrain.json from OS Terrain 50 (LS-2).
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
import { mkdir, writeFile } from 'node:fs/promises';
import { CELL, RAW, readWindow } from './os-terrain.mjs';

const PRODUCT = 'https://api.os.uk/downloads/v1/products/Terrain50/downloads';
const FORMAT = 'ASCII Grid and GML (Grid)';
const OUT = 'scripts/data/terrain'; // not sent to visitors: ground.py draws from it

// Crop window in OS grid metres (cell corners). The camera stands near SH 635 545 looking
// west, so the window reaches 19 km west (Nantlle ridge and beyond) and 8 km either side.
const WINDOW = { east0: 244000, east1: 268000, north0: 346000, north1: 362000 };

// Lakes: a point inside each, flood-filled across cells at the same flattened level.
// Grid references: Llydaw SH 631 544, Glaslyn SH 616 546.
const LAKES = [
  { id: 1, name: 'Llyn Llydaw', east: 263100, north: 354400 },
  { id: 2, name: 'Glaslyn', east: 261600, north: 354600 },
];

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

async function main() {
  await download();
  const { tiles, cols, rows, heights } = await readWindow(WINDOW);
  console.log(`Read tiles ${tiles.join(', ')}`);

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
