// Screenshots the scene at laptop and phone sizes in deterministic mode (SKY-7).
// Usage: node scripts/shoot.mjs [baseUrl|serve] [query] [outDir] [path] [key]
//   "serve" (the default) runs astro preview on the current build for this run only.
//   path defaults to /lookdev; key (e.g. ArrowUp) is pressed once the scene is showing.
//   e.g. node scripts/shoot.mjs http://localhost:4321 "t=2026-08-12T00:30:00Z&seed=1&kp=5"
//   (the default query uses look.ts's hero time)
// Uses the real GPU (headed launch options), so frames look as they do in a browser.
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { withPreview } from './serve.mjs';

export const VIEWPORTS = {
  laptop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

/** The hero time from src/scene/look.ts, read as text so screenshots always match the baked look. */
function heroTime() {
  const m = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'));
  if (!m?.[1]) throw new Error('heroTime not found in src/scene/look.ts');
  return m[1];
}

export const DEFAULT_QUERY = `t=${heroTime()}&seed=1&kp=5`;

export async function shoot(base, query, outDir, path = '/lookdev', key = '') {
  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  const files = {};
  try {
    for (const [name, viewport] of Object.entries(VIEWPORTS)) {
      const page = await browser.newPage(viewport);
      const logs = [];
      page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
      page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
      await page.goto(`${base}${path}?${query}`);
      try {
        await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 60000 });
      } catch (e) {
        console.error(logs.join('\n'));
        throw e;
      }
      // The landing crossfades from its poster to the canvas (0.8 s) once the scene is ready.
      await page.waitForFunction(() => document.querySelector('[data-landing]')?.getAttribute('data-scene') !== 'poster');
      await page.waitForTimeout(1000);
      if (key) {
        await page.keyboard.press(key);
        await page.waitForTimeout(4000);
      }
      const file = `${outDir}/${name}.png`;
      await page.screenshot({ path: file });
      files[name] = file;
      const errors = logs.filter((l) => /error|warn/i.test(l));
      if (errors.length) console.log(`${name} console:\n${errors.join('\n')}`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [base = 'serve', query = DEFAULT_QUERY, outDir = 'test-results/shots', path, key] = process.argv.slice(2);
  // "serve" starts astro preview on dist/ for this run only (build first).
  const run = (b) => shoot(b, query, outDir, path, key);
  console.log(base === 'serve' ? await withPreview(run) : await run(base));
}
