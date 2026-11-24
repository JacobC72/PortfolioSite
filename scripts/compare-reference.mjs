// Side-by-side check of the scene's proportions against the reference photo (phase 1).
// Shoots laptop and phone frames in deterministic mode, draws the composition guides on
// both, and writes test-results/compare/{laptop,phone}.png. Local only: the reference
// photo is third-party and not in git.
// Usage: npm run compare:reference [-- baseUrl [extraQuery]]   (dev server must be running)
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { DEFAULT_QUERY, shoot } from './shoot.mjs';

const REFERENCE = 'docs/reference/star-gazing-llyn-ogwen.jpg';
const OUT = 'test-results/compare';

/** Reads GUIDES from src/scene/dev/guides.ts without a TypeScript toolchain. */
async function readGuides() {
  const src = await readFile('src/scene/dev/guides.ts', 'utf8');
  const re = /name: '([^']+)', x1: ([\d.]+), y1: ([\d.]+), x2: ([\d.]+), y2: ([\d.]+), color: '([^']+)'/g;
  return [...src.matchAll(re)].map(([, name, x1, y1, x2, y2, color]) => ({ name, x1: +x1, y1: +y1, x2: +x2, y2: +y2, color }));
}

function guidesSvg(guides, width, height) {
  const lines = guides
    .map((g) => `<line x1="${g.x1 * width}" y1="${g.y1 * height}" x2="${g.x2 * width}" y2="${g.y2 * height}" stroke="${g.color}" stroke-width="${Math.max(2, width / 600)}" stroke-dasharray="12 8"/>`)
    .join('');
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${lines}</svg>`);
}

async function main() {
  if (!existsSync(REFERENCE)) throw new Error(`${REFERENCE} not found (it is local only, not in git)`);
  const [base = 'http://localhost:4321', extra = ''] = process.argv.slice(2);
  const guides = await readGuides();
  const shots = await shoot(base, `${DEFAULT_QUERY}${extra ? `&${extra}` : ''}`, `${OUT}/raw`);
  await mkdir(OUT, { recursive: true });

  for (const [name, file] of Object.entries(shots)) {
    const shot = sharp(file);
    const { width = 0, height = 0 } = await shot.metadata();
    // The photo at the same height as the screenshot, with its own guides.
    const photo = await sharp(REFERENCE).resize({ height }).toBuffer({ resolveWithObject: true });
    const pw = photo.info.width;
    const photoWithGuides = await sharp(photo.data).composite([{ input: guidesSvg(guides, pw, height) }]).png().toBuffer();
    const shotWithGuides = await shot.composite([{ input: guidesSvg(guides, width, height) }]).png().toBuffer();
    const gap = 16;
    await sharp({ create: { width: pw + gap + width, height, channels: 3, background: '#000' } })
      .composite([
        { input: photoWithGuides, left: 0, top: 0 },
        { input: shotWithGuides, left: pw + gap, top: 0 },
      ])
      .png()
      .toFile(`${OUT}/${name}.png`);
    console.log(`${OUT}/${name}.png`);
  }
}

await main();
