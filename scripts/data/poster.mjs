// The landing's posters (LS-1): stills of the scene, shown at first paint and crossfaded into the
// live canvas once it is ready. Shot from /lookdev (no HTML over the canvas) in deterministic mode
// at the hero time, on a night with no moon and no aurora: the live scene starts exactly like that, and
// tonight's moon and aurora then arrive in it (src/scene/Scene.tsx). No bloom, as most screens have none.
//
// Each poster is the widest aspect of its band (portrait below 1, landscape above), so
// `object-fit: cover` only ever crops its sides, as the live frame does: the scene's field of view
// is vertical, so a wider screen shows more at the sides, never more at the top or bottom.
//
// The ground posters leave the signpost card out. The card sits at a fraction of the window's
// width, which the cropped poster can't follow at other aspects, so it would land off its text.
// Instead the card is cut out of a second shot, as the scene draws it (exposure, the lantern's
// glow, the post chain), and the page shows it in the text's own layer until the scene is live
// (sign-<frame>.webp; src/components/Signpost.astro).
//
// Usage: npm run build, then npm run data:poster [baseUrl] (by default it serves dist/ itself).
import { mkdir, rm } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { withPreview } from '../serve.mjs';
import { DEFAULT_QUERY } from '../shoot.mjs';

const OUT = 'public/poster';
const ARGS = ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'];
const SCALE = 2;
const SIGNPOST = 'public/scene/signpost.webp';

// Viewport × deviceScaleFactor 2 gives the pixel size (the high tier caps the pixel ratio at 2).
const FRAMES = {
  landscape: { width: 1200, height: 545 }, // 2400 × 1090, aspect 2.2
  portrait: { width: 600, height: 800 }, // 1200 × 1600, aspect 0.75
};

// Two stills per composition: on the ground (`/`), and looking up (`/sky` and every item page, so
// a direct visit never flashes the ground before the scene is live; SN-3, PG-3). /lookdev has no
// stage script, so the look-up is set before the page loads, as the stage would set it.
const VIEWS = {
  '': { lift: 0, ground: true },
  'sky-': { lift: 1, ground: false },
};

const base = process.argv[2] ?? 'serve';
await mkdir(OUT, { recursive: true });
await (base === 'serve' ? withPreview(shootAll) : shootAll(base));

/** The canvas as PNG, two frames after any change, so the reflection and post chain have settled. */
async function still(page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  return page.locator('canvas').screenshot();
}

async function shootAll(base) {
  const browser = await chromium.launch({ args: ARGS });
  try {
    for (const [prefix, view] of Object.entries(VIEWS))
      for (const [frame, viewport] of Object.entries(FRAMES)) {
        const name = `${prefix}${frame}`;
        const page = await browser.newPage({ viewport, deviceScaleFactor: SCALE });
        await page.addInitScript((lift) => {
          window.__view = {
            lift,
            parallaxX: 0,
            parallaxY: 0,
            // The card's corners in CSS pixels, reported by the scene every frame.
            onSign: (quad) => (window.__signQuad = quad),
            onSky: null,
            focus: { u: 0.5, v: 0.5, zoom: 0 },
          };
        }, view.lift);
        await page.goto(`${base}/lookdev?${DEFAULT_QUERY.replace(/kp=\d/, 'kp=0')}&quality=medium`);
        await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 90_000 });

        let poster;
        if (view.ground) {
          const withCard = await still(page);
          const quad = await page.evaluate(() => window.__signQuad);
          await page.evaluate(() => (window.__view.hideSign = true));
          poster = await still(page);
          await writeCutout(withCard, poster, quad, `${OUT}/sign-${frame}.webp`);
        } else {
          poster = await still(page);
        }
        await page.close();

        const tmp = sharp(poster);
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

/**
 * The card as the scene drew it: the shot with the card, inside the card's rectangle, opaque where
 * the cut-out is and, around it, as far as the card changed the frame (the lantern's glow). The
 * part below the frame (the post's foot runs out of it) is left transparent.
 */
async function writeCutout(withPng, withoutPng, quad, file) {
  // At rest the card faces the camera square on: its quad is a rectangle.
  const [left, top, right, bottom] = [quad[0], quad[1], quad[2], quad[5]].map((v) => Math.round(v * SCALE));
  const width = right - left;
  const height = bottom - top;
  const meta = await sharp(withPng).metadata();
  const visible = Math.min(height, meta.height - top);
  const region = { left, top, width, height: visible };
  const raw = (png) => sharp(png).extract(region).removeAlpha().raw().toBuffer();
  const [a, b] = await Promise.all([raw(withPng), raw(withoutPng)]);
  const shape = await sharp(SIGNPOST).resize(width, height, { fit: 'fill' }).ensureAlpha().extractChannel(3).raw().toBuffer();

  const out = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * visible; i++) {
    let diff = 0;
    for (let c = 0; c < 3; c++) diff = Math.max(diff, Math.abs(a[i * 3 + c] - b[i * 3 + c]) / 255);
    // Film grain differs between the two shots by a few levels: ignore that much.
    const glow = Math.max(0, diff - 0.03) * 12;
    const alpha = Math.min(1, shape[i] / 255 + glow);
    for (let c = 0; c < 3; c++) out[i * 4 + c] = a[i * 3 + c];
    out[i * 4 + 3] = Math.round(alpha * 255);
  }
  await rm(file, { force: true });
  const s = await sharp(out, { raw: { width, height, channels: 4 } })
    .webp({ quality: 85, alphaQuality: 90, effort: 6 })
    .toFile(file);
  console.log(`${file}: ${width}×${height}  ${(s.size / 1024).toFixed(0)} KB`);
}
