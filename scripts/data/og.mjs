// Share images (Open Graph): 1200×630, saved to public/og/<key>.jpg. The
// keys match src/layouts/og.ts: a plain card with the portrait (the opening page, About, the plain view),
// the scene on the ground (/night), the whole sky (/sky), and each section's constellation as its page
// frames it (its items use it too).
//
// The scene is shot in deterministic mode at the hero time, with the page's own text hidden. Then the
// name, and a section's title, are set over it in the site's typeface. The words come from the content
// files, and stay inside the centre square (630 px), which is all that WhatsApp's small preview shows.
//
// Usage: npm run build, then npm run data:og [baseUrl] (by default it serves dist/ itself).
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { parse } from 'yaml';
import { withPreview } from '../serve.mjs';
import { DEFAULT_QUERY } from '../shoot.mjs';

const OUT = 'public/og';
const ARGS = ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'];
const SIZE = { width: 1200, height: 630 };
const MAX_KB = 150;

// Sections whose page was built (a section exists while its constellation is drawn).
const SECTIONS = ['research', 'projects', 'hobbies', 'path', 'learning', 'writing'];
const read = async (file) => parse(await readFile(file, 'utf8'));
const site = await read('src/content/site.yaml');
const sections = await read('src/content/sky.yaml');
const SHOTS = [
  ['home', '/'],
  ['night', '/night'],
  ['sky', '/sky'],
  ...SECTIONS.filter((id) => existsSync(`dist/${id}.html`)).map((id) => [id, `/${id}`, sections[id].label]),
];

const HIDE = `
  [data-panel], [data-menu], [data-key], [data-sky-nav], [data-look-down], [data-tip],
  .prompt, .sky-layer .label, [data-sign], [data-readout] { visibility: hidden !important; }
`;

/** The words, over the page. A page with a section leads with it, then the name; others lead with the name. */
const CARD = `
  .og { position: fixed; inset: 0; z-index: 99; display: flex; flex-direction: column; align-items: center;
    font-family: var(--font-body); text-align: center; color: #fff; padding-top: 44px; }
  .og b { font-size: 62px; line-height: 1.1; font-weight: 700; max-width: 600px; }
  .og span { margin-top: 12px; font-size: 32px; line-height: 1.2; }
  .og.plain { background: #fff; color: #17212b; padding-top: 52px; }
  .og.plain b { color: #1c5a86; font-size: 76px; }
  .og img { position: absolute; bottom: 0; left: 50%; height: 380px; transform: translateX(-50%); }
`;
const card = ({ plain, title, line, portrait }) => {
  const el = document.createElement('div');
  el.className = plain ? 'og plain' : 'og';
  for (const [tag, text] of [['b', title], ['span', line]]) if (text) el.append(Object.assign(document.createElement(tag), { textContent: text }));
  if (portrait) el.append(Object.assign(new Image(), { src: portrait }));
  document.body.append(el);
};

const base = process.argv[2] ?? 'serve';
await mkdir(OUT, { recursive: true });
await (base === 'serve' ? withPreview(shootAll) : shootAll(base));

async function shootAll(base) {
  const browser = await chromium.launch({ args: ARGS });
  try {
    for (const [key, path, section] of SHOTS) {
      // A section's page frames its stars left of centre, where they sit beside the panel
      // (look.ts, focusX); the image keeps that framing. (Shooting wider and cropping doesn't
      // work: past the posters' widest aspect, 2.2, the frame runs off the edge of the sky.)
      const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 1 });
      // Reduced motion: no parallax drift and no draw-in, so the frame is the settled view.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`${base}${path}?${DEFAULT_QUERY}`);
      const plain = key === 'home';
      if (!plain) {
        // Section pages start the scene on the first input (client:interaction): a key that does nothing.
        await page.keyboard.press('Shift');
        await page.waitForSelector('[data-landing][data-scene="live"]', { timeout: 90_000 });
        await page.addStyleTag({ content: HIDE });
        // Only the section's own lines: its neighbours' would run through the words.
        if (section) await page.addStyleTag({ content: `svg [data-constellation]:not([data-constellation="${key}"]) { visibility: hidden !important; }` });
      }
      await page.addStyleTag({ content: CARD });
      await page.evaluate(
        card,
        plain
          ? { plain, title: site.name, line: site.welcome.heading, portrait: '/portrait.webp' }
          : { plain, title: section ?? site.name, line: section ? site.name : '' },
      );
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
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
