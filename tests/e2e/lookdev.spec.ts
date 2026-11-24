/**
 * Deterministic mode (SKY-7): the same ?t=&seed=&kp= gives the same frame on every load.
 * The hero time is read from look.ts, so these follow the baked look.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const heroTime = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'))?.[1] ?? '';
const URL = `/lookdev?t=${heroTime}&seed=1&kp=5`;

async function frame(page: Page, query = ''): Promise<Buffer> {
  await page.goto(URL + query);
  await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 90_000 });
  // A few more frames so the reflection and post chain have settled.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return page.locator('canvas').screenshot();
}

// The low tier, because CI renders on the CPU (SwiftShader), where the high tier takes minutes
// per frame. Determinism doesn't depend on the tier: every tier is fixed in deterministic mode.
test('the same parameters give the same frame on every load @determinism', async ({ page }) => {
  const first = await frame(page, '&quality=low');
  const second = await frame(page, '&quality=low');
  expect(second.equals(first)).toBe(true);
});

test('matches the reference screenshot @visual', async ({ page }) => {
  await frame(page);
  await expect(page.locator('canvas')).toHaveScreenshot('lookdev.png');
});
