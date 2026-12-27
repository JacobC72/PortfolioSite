// Share images (Open Graph): 1200×630 stills of the scene in
// deterministic mode at the hero time, one per view, saved to public/og/<key>.jpg. The keys match
// src/layouts/og.ts: the ground (home, About, the plain view), the whole sky (/sky), and each
// section's constellation as its page frames it (its items use it too).
//
// Each page is shot with every piece of HTML text hidden (the panel, menu, key, labels, prompts,
// the signpost's words): the card that shows the image carries the title. The stars and the
// constellation lines stay; they are drawn, not written.
//
// Usage: npm run build, then npm run data:og [baseUrl] (by default it serves dist/ itself).
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { withPreview } from '../serve.mjs';
import { DEFAULT_QUERY } from '../shoot.mjs';

const OUT = 'public/og';
const ARGS = ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'];
const SIZE = { width: 1200, height: 630 };
const MAX_KB = 150;

// Sections whose page was built (a section exists while its constellation is drawn).
const SECTIONS = ['research', 'projects', 'hobbies', 'path', 'learning', 'writing'];
const SHOTS = [
  ['home', '/night'],
  ['sky', '/sky'],
  ...SECTIONS.filter((id) => existsSync(`dist/${id}.html`)).map((id) => [id, `/${id}`]),
];

const HIDE = `
  [data-panel], [data-menu], [data-key], [data-sky-nav], [data-look-down], [data-tip],
  .prompt, .sky-layer .label, [data-sign] { visibility: hidden !important; }
`;

const base = process.argv[2] ?? 'serve';
await mkdir(OUT, { recursive: true });
await (base === 'serve' ? withPreview(shootAll) : shootAll(base));

async function shootAll(base) {
  const browser = await chromium.launch({ args: ARGS });
  try {
    for (const [key, path] of SHOTS) {
      // A section's page frames its stars left of centre, where they sit beside the panel
      // (look.ts, focusX); the image keeps that framing. (Shooting wider and cropping doesn't
      // work: past the posters' widest aspect, 2.2, the frame runs off the edge of the sky.)
      const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
      // Reduced motion: no parallax drift and no draw-in, so the frame is the settled view.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`${base}${path}?${DEFAULT_QUERY}`);
      // Section pages start the scene on the first input (client:interaction): a key that does nothing.
      await page.keyboard.press('Shift');
      await page.waitForSelector('[data-landing][data-scene="live"]', { timeout: 90_000 });
      await page.addStyleTag({ content: HIDE });
      // The crossfade from the poster (0.8 s) and a few frames for the post chain to settle.
      await page.waitForTimeout(1500);
      const png = await page.screenshot();
      await page.close();

      const file = `${OUT}/${key}.jpg`;
      // The largest quality that fits the budget: shares are fetched by crawlers on slow links.
      let out;
      for (let q = 86; q >= 50; q -= 4) {
        out = await sharp(png).jpeg({ quality: q, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
        if (out.length <= MAX_KB * 1024) break;
      }
      await writeFile(file, out);
      console.log(`${key}: ${(out.length / 1024).toFixed(0)} KB`);
    }
  } finally {
    await browser.close();
  }
}
