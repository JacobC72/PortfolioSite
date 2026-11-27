// The landing's posters (LS-1): stills of the scene, shown at first paint and crossfaded into the
// live canvas once it is ready. Shot from /lookdev (no HTML over the canvas) in deterministic mode
// at the hero time, which is also what the live scene shows at load until phase 5.
//
// Each poster is the widest aspect of its band (portrait below 1, landscape above), so
// `object-fit: cover` only ever crops its sides, as the live frame does: the scene's field of view
// is vertical, so a wider screen shows more at the sides, never more at the top or bottom.
//
// Usage: npm run build, then npm run data:poster [baseUrl] (by default it serves dist/ itself).
import { mkdir, rm } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { withPreview } from '../serve.mjs';
import { DEFAULT_QUERY } from '../shoot.mjs';

const OUT = 'public/poster';
const ARGS = ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'];

// Viewport × deviceScaleFactor 2 gives the pixel size (the high tier caps the pixel ratio at 2).
const FRAMES = {
  landscape: { width: 1200, height: 545 }, // 2400 × 1090, aspect 2.2
  portrait: { width: 600, height: 800 }, // 1200 × 1600, aspect 0.75
};

// Two stills per composition: on the ground (`/`), and looking up (`/sky` and every item page, so
// a direct visit never flashes the ground before the scene is live; SN-3, PG-3). /lookdev has no
// stage script, so the look-up is set before the page loads, as the stage would set it.
const VIEWS = {
  '': null,
  'sky-': { lift: 1, parallaxX: 0, parallaxY: 0, onSign: null, onSky: null, focus: { u: 0.5, v: 0.5, zoom: 0 } },
};

const base = process.argv[2] ?? 'serve';
await mkdir(OUT, { recursive: true });
await (base === 'serve' ? withPreview(shootAll) : shootAll(base));

async function shootAll(base) {
const browser = await chromium.launch({ args: ARGS });
try {
  for (const [prefix, view] of Object.entries(VIEWS))
  for (const [frame, viewport] of Object.entries(FRAMES)) {
    const name = `${prefix}${frame}`;
    const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
    if (view) await page.addInitScript((v) => (window.__view = v), view);
    await page.goto(`${base}/lookdev?${DEFAULT_QUERY}`);
    await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 90_000 });
    // A few more frames, so the reflection and post chain have settled.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const png = await page.locator('canvas').screenshot();
    await page.close();

    const tmp = sharp(png);
    const avif = `${OUT}/${name}.avif`;
    const webp = `${OUT}/${name}.webp`;
    await rm(avif, { force: true });
    await rm(webp, { force: true });
    const a = await tmp.clone().avif({ quality: 55, effort: 9, chromaSubsampling: '4:4:4' }).toFile(avif);
    const w = await tmp.clone().webp({ quality: 78, effort: 6 }).toFile(webp);
    console.log(`${name}: ${a.width}×${a.height}  avif ${(a.size / 1024).toFixed(0)} KB  webp ${(w.size / 1024).toFixed(0)} KB`);
  }
} finally {
  await browser.close();
}
}
