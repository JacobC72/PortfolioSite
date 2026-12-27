// Builds public/scene/milkyway-4k.webp from ESA's Gaia DR2 all-sky colour
// map in equirectangular projection (galactic coordinates, the galactic centre in the middle,
// longitude increasing to the left).
//
// Downloads the 4000×2000 PNG once into data/raw/ (gitignored), takes out the point
// stars (the scene draws its own) and writes a WebP. Only pixels that stand well above their
// surroundings are replaced, by a median: filtering the whole image smeared the dust lanes into
// brush strokes, which made the sky look painted. Grading happens in the sky
// shader, so it stays tunable.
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

/** How far (0 to 255) a pixel stands above the local median before it counts as a star. */
const STAR_ABOVE = 38;

async function removeStars() {
  const { data, info } = await sharp(RAW).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const smooth = await sharp(RAW).removeAlpha().median(9).raw().toBuffer();
  const { width, height } = info;
  const out = Buffer.from(data);
  const above = (i) => data[i] + data[i + 1] + data[i + 2] - smooth[i] - smooth[i + 1] - smooth[i + 2];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (above((y * width + x) * 3) < STAR_ABOVE * 3) continue;
      // The star and the soft edge round it.
      for (let v = Math.max(0, y - 2); v <= Math.min(height - 1, y + 2); v++)
        for (let h = -2; h <= 2; h++) {
          const j = (v * width + ((x + h + width) % width)) * 3;
          if (above(j) > STAR_ABOVE) for (let c = 0; c < 3; c++) out[j + c] = smooth[j + c];
        }
    }
  return sharp(out, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

async function main() {
  await download();
  const starless = await removeStars();
  const file = `${OUT}/milkyway-4k.webp`;
  const info = await sharp(starless).webp({ quality: 82 }).toFile(file);
  console.log(`${file}: ${info.width}×${info.height}, ${(info.size / 1024).toFixed(0)} KB`);
}

await main();
