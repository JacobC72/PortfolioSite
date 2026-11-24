// Builds public/scene/stars.bin from the Yale Bright Star Catalogue, 5th ed. (CDS V/50).
//
// Downloads the fixed-width catalogue once into data/raw/ (gitignored) and writes, for every
// star with a position, sorted brightest first, 10 bytes:
//   RA (Float32, radians, J2000), Dec (Float32, radians), Vmag × 10 (Int8), B−V × 50 (Int8).
// Credit: Hoffleit & Warren, The Bright Star Catalogue, 5th Revised Ed. (1991), via CDS.
//
// Usage: npm run data:stars
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'fflate';

// The same fixed-width file: CDS first, then the Harvard Telescope Data Center mirror.
const URLS = ['https://cdsarc.cds.unistra.fr/ftp/V/50/catalog.gz', 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz'];
const RAW = 'data/raw/bsc5-catalog.gz';
const OUT = 'public/scene/stars.bin';
export const STAR_BYTES = 10;

async function download() {
  if (existsSync(RAW)) return;
  for (const url of URLS) {
    console.log(`Downloading ${url}…`);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await mkdir('data/raw', { recursive: true });
      await writeFile(RAW, new Uint8Array(await res.arrayBuffer()));
      return;
    } catch (err) {
      console.warn(`  failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`Could not download BSC5. Save catalog.gz from CDS V/50 to ${RAW} by hand.`);
}

/** Parses one catalogue line (byte positions from the CDS ReadMe, 1-based). */
export function parseLine(line) {
  const f = (a, b) => line.slice(a - 1, b).trim();
  const rah = f(76, 77);
  const vmag = f(103, 107);
  if (rah === '' || vmag === '') return null; // a few entries (novae, non-stellar) have no data
  const ra = ((Number(rah) + Number(f(78, 79)) / 60 + Number(f(80, 83)) / 3600) * 15 * Math.PI) / 180;
  const sign = f(84, 84) === '-' ? -1 : 1;
  const dec = (sign * (Number(f(85, 86)) + Number(f(87, 88)) / 60 + Number(f(89, 90)) / 3600) * Math.PI) / 180;
  const bvRaw = f(110, 114);
  return { hr: Number(f(1, 4)), ra, dec, mag: Number(vmag), bv: bvRaw === '' ? 0.6 : Number(bvRaw) };
}

async function main() {
  await download();
  const text = new TextDecoder('latin1').decode(gunzipSync(await readFile(RAW)));
  const stars = text.split(/\r?\n/).map(parseLine).filter((s) => s !== null);
  stars.sort((a, b) => a.mag - b.mag);
  const buf = Buffer.alloc(stars.length * STAR_BYTES);
  stars.forEach((s, i) => {
    const o = i * STAR_BYTES;
    buf.writeFloatLE(s.ra, o);
    buf.writeFloatLE(s.dec, o + 4);
    buf.writeInt8(Math.round(s.mag * 10), o + 8);
    buf.writeInt8(Math.max(-128, Math.min(127, Math.round(s.bv * 50))), o + 9);
  });
  await writeFile(OUT, buf);
  console.log(`${OUT}: ${stars.length} stars, ${(buf.length / 1024).toFixed(0)} KB; brightest HR ${stars[0].hr} (${stars[0].mag})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
