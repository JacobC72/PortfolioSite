// Builds public/scene/milkyway-4k.webp and milkyway-2k.webp from ESA's Gaia DR2 all-sky colour
// map in equirectangular projection (galactic coordinates, the galactic centre in the middle,
// longitude increasing to the left).
//
// Downloads the 4000×2000 PNG once into data/raw/ (gitignored), removes point stars with a
// median filter (the scene draws its own stars) and writes two WebP sizes. Grading happens
// in the sky shader, so it stays tunable.
// Credit: ESA/Gaia/DPAC, CC BY-SA 3.0 IGO. Adapted (stars removed, resized), so the derived
// textures are CC BY-SA 3.0 IGO too (see public/scene/CREDITS.md).
//
// Usage: npm run data:milkyway
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const URL =
  'https://sci.esa.int/documents/33580/35361/1567215018536-ESA_Gaia_DR2_AllSky_Brightness_Colour_Cartesian_4000x2000.png/1cc58917-c0b0-1aca-ec41-be321c5c36d0?version=1.0&t=1567215037140&download=true';
const RAW = 'data/raw/gaia-dr2-colour-4000x2000.png';
const OUT = 'public/scene';

async function download() {
  if (existsSync(RAW)) return;
  console.log('Downloading the Gaia DR2 colour map (13 MB)…');
  const res = await fetch(URL, { signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}. Download the 4000×2000 PNG from sci.esa.int (asset 60196) to ${RAW}.`);
  await mkdir('data/raw', { recursive: true });
  await writeFile(RAW, new Uint8Array(await res.arrayBuffer()));
}

async function main() {
  await download();
  const starless = await sharp(RAW).removeAlpha().median(5).toBuffer();
  for (const [name, width, quality] of [
    ['milkyway-4k.webp', 4000, 82],
    ['milkyway-2k.webp', 2000, 80],
  ]) {
    const info = await sharp(starless).resize({ width, height: width / 2 }).webp({ quality }).toFile(`${OUT}/${name}`);
    console.log(`${OUT}/${name}: ${info.width}×${info.height}, ${(info.size / 1024).toFixed(0)} KB`);
  }
}

await main();
