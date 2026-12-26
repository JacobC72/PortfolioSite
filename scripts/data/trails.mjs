// What the trail view needs besides the route (BW-2), for every trail in public/trails/*.json:
//
//   npm run data:trails                          the relief round it, public/trails/<name>.bin
//   npm run data:trails -- --stills [baseUrl]    a still of the finished trail, <name>.webp, shot from
//                                                its activity's page (npm run build first; by default
//                                                it serves dist/ itself)
//
// Needs the OS terrain (npm run data:terrain downloads it).
// Contains OS data © Crown copyright and database right 2026 (Open Government Licence v3).
import { readdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { withPreview } from '../serve.mjs';
import { encodeRelief, windowFor } from './activities/relief.mjs';
import { readWindow } from './os-terrain.mjs';

const DIR = 'public/trails';
const MARGIN = 1000;
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

async function reliefs() {
  for (const file of readdirSync(DIR).filter((f) => f.endsWith('.json'))) {
    const json = await readFile(`${DIR}/${file}`);
    const w = windowFor(JSON.parse(json.toString()), MARGIN);
    const grid = await readWindow(w);
    const relief = encodeRelief(w, grid);
    if (!relief) throw new Error(`${file}: the ground is too steep for one byte a point`);
    await writeFile(`${DIR}/${file.replace('.json', '.bin')}`, relief.bytes);
    // Cloudflare compresses the JSON, but not an unknown binary type.
    const total = relief.bytes.length + gzipSync(json).length;
    console.log(`${file}: ${grid.cols}×${grid.rows}, ${1 / relief.steps} m steps, ${kb(relief.bytes.length)}; ${kb(total)} with the route`);
  }
}

/** The finished trail as the live view draws it, with no motion, at twice a 640-pixel frame. */
async function stills(base) {
  const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  try {
    const sitemap = await (await fetch(`${base}/sitemap-0.xml`)).text();
    const paths = [...sitemap.matchAll(/<loc>https:\/\/[^/<]+(\/hobbies\/[^/<]+\/[^/<]+)<\/loc>/g)].map((m) => m[1]);
    if (paths.length === 0) throw new Error('No activity pages in the sitemap');
    await Promise.all(paths.map(async (path) => {
      const page = await browser.newPage({ viewport: { width: 680, height: 1400 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
      await page.goto(base + path);
      const trail = page.locator('[data-trail]');
      await trail.scrollIntoViewIfNeeded();
      await page.locator('[data-trail][data-state="done"]').waitFor({ timeout: 30_000 });
      await page.addStyleTag({ content: '[data-trail] button, [data-trail] img { display: none !important; } [data-trail] * { border: 0 !important; border-radius: 0 !important; }' });
      await page.waitForTimeout(600);
      const png = await trail.locator('canvas').screenshot();
      // The canvas can start between two pixels, which leaves a line of the frame along an edge.
      const { width = 0, height = 0 } = await sharp(png).metadata();
      const inside = { left: 4, top: 3, width: width - 8, height: height - 6 };
      const webp = await sharp(png).extract(inside).resize(1280, 960, { fit: 'fill' }).webp({ quality: 82 }).toBuffer();
      const name = await trail.getAttribute('data-trail');
      await writeFile(`${DIR}/${name}.webp`, webp);
      console.log(`${name}.webp: ${kb(webp.length)}`);
    }));
  } finally {
    await browser.close();
  }
}

const [mode, base] = process.argv.slice(2);
if (mode === '--stills') await (base ? stills(base) : withPreview(stills));
else await reliefs();
