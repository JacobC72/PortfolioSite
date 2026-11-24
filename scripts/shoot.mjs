// Screenshots the scene at laptop and phone sizes in deterministic mode (SKY-7).
// Usage: node scripts/shoot.mjs [baseUrl] [query] [outDir]
//   e.g. node scripts/shoot.mjs http://localhost:4321 "t=2026-08-12T00:30:00Z&seed=1&kp=5"
//   (the default query uses look.ts's hero time)
// Uses the real GPU (headed launch options), so frames look as they do in a browser.
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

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

export async function shoot(base, query, outDir, path = '/lookdev') {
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
  const [base = 'http://localhost:4321', query = DEFAULT_QUERY, outDir = 'test-results/shots'] = process.argv.slice(2);
  console.log(await shoot(base, query, outDir));
}
