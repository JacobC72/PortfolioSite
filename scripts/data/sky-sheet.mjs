// The live sky's contact sheet: how the frame looks across the
// year now that the sky shows the real time (SKY-1), against the composed hero shot.
//
// 12 months (the 15th) × 3 times (21:00, 03:00 and 13:00 UTC: an evening, the small hours, and a
// daytime visit, which is still drawn as night), for the ground (/lookdev, the scene alone) and the
// sky (/sky, with the constellations), at laptop and phone sizes. Each set is also tiled into one
// labelled sheet, with the hero shot first for comparison.
//
// Usage: npm run build, then npm run data:sky-sheet [outDir] [year]
//   (default playwright-report/sky-sheet and 2027). Uses the real GPU; takes several minutes.
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { withPreview } from '../serve.mjs';
import { VIEWPORTS } from '../shoot.mjs';
import { readFileSync } from 'node:fs';

const OUT = process.argv[2] ?? 'playwright-report/sky-sheet';
const YEAR = Number(process.argv[3] ?? 2027);
const ARGS = ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'];
const HOURS = ['21:00', '03:00', '13:00'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const VIEWS = { ground: '/lookdev', sky: '/sky' };
const HERO = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'))?.[1];
if (!HERO) throw new Error('heroTime not found in src/scene/look.ts');

/** Every moment to shoot: the hero first, then month by month. */
const MOMENTS = [
  { key: 'hero', label: `Hero · ${HERO.slice(0, 16).replace('T', ' ')} UTC`, t: HERO },
  ...MONTHS.flatMap((m, i) =>
    HOURS.map((h) => {
      // 03:00 is the small hours after the 15th's evening.
      const day = h === '03:00' ? 16 : 15;
      const t = `${YEAR}-${String(i + 1).padStart(2, '0')}-${day}T${h}:00Z`;
      return { key: `${String(i + 1).padStart(2, '0')}-${h.slice(0, 2)}`, label: `${day} ${m} ${h} UTC`, t };
    }),
  ),
];

await withPreview(async (base) => {
  const browser = await chromium.launch({ args: ARGS });
  try {
    for (const [view, path] of Object.entries(VIEWS)) {
      for (const [size, viewport] of Object.entries(VIEWPORTS)) {
        const dir = `${OUT}/${view}-${size}`;
        await mkdir(dir, { recursive: true });
        // Reduced motion: no parallax and no draw-in, so each frame is the settled view.
        const ctx = await browser.newContext({ ...viewport, reducedMotion: 'reduce' });
        const page = await ctx.newPage();
        const files = [];
        for (const m of MOMENTS) {
          await page.goto(`${base}${path}?t=${m.t}&seed=1&kp=5`);
          await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 90_000 });
          await page.waitForFunction(() => document.querySelector('[data-landing]')?.getAttribute('data-scene') !== 'poster');
          await page.waitForTimeout(1200);
          const file = `${dir}/${m.key}.png`;
          await page.screenshot({ path: file });
          files.push({ file, label: m.label });
        }
        await ctx.close();
        await tile(files, `${OUT}/sheet-${view}-${size}.jpg`, size);
        console.log(`${view} ${size}: ${files.length} frames`);
      }
    }
  } finally {
    await browser.close();
  }
});

/** One image: the hero alone on the first row, then a row per month with its three times. */
async function tile(files, out, size) {
  const w = size === 'laptop' ? 480 : 180;
  const h = size === 'laptop' ? 300 : 390;
  const gap = 6;
  const cols = HOURS.length;
  const rows = 1 + MONTHS.length;
  const width = cols * w + (cols + 1) * gap;
  const height = rows * h + (rows + 1) * gap;
  const font = size === 'laptop' ? 15 : 12;
  const parts = await Promise.all(
    files.map(async ({ file, label }, i) => {
      const cell = i === 0 ? 0 : i + cols - 1; // the hero takes the first row on its own
      const x = gap + (cell % cols) * (w + gap);
      const y = gap + Math.floor(cell / cols) * (h + gap);
      const text = Buffer.from(
        `<svg width="${w}" height="${h}"><rect x="0" y="0" width="${w}" height="${font + 10}" fill="rgba(0,0,0,0.6)"/>` +
          `<text x="6" y="${font + 3}" font-family="Consolas, monospace" font-size="${font}" fill="#f2b45a">${label}</text></svg>`,
      );
      const input = await sharp(file).resize(w, h, { fit: 'cover' }).composite([{ input: text }]).toBuffer();
      return { input, left: x, top: y };
    }),
  );
  const sheet = await sharp({ create: { width, height, channels: 3, background: '#111' } })
    .composite(parts)
    .jpeg({ quality: 82 })
    .toBuffer();
  await writeFile(out, sheet);
}
