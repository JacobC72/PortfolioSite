/**
 * The live sky (SKY, phase 5). The stars always show the composed hero night unless ?t= gives
 * another (SKY-7); only the moon (SKY-3), the aurora's Kp (SKY-4), the readout (SKY-5) and the
 * meteors are live.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { parse } from 'yaml';

const heroTime = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'))?.[1] ?? '';
const site = (parse(readFileSync('src/content/site.yaml', 'utf8')) as { sky: { readout: { place: string; coordinates: string; moon: string; kp: string; phases: Record<string, string> } } }).sky
  .readout;

async function openSky(page: Page, query: string): Promise<void> {
  await page.goto(`/sky?${query}`);
  await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
}

const skyTime = (page: Page) => page.evaluate(() => window.__view?.skyTime ?? '');

/** Half size and the low tier, as in the determinism test (CI renders on the CPU). */
async function halfSize(page: Page): Promise<void> {
  const size = page.viewportSize();
  if (size) await page.setViewportSize({ width: Math.round(size.width / 2), height: Math.round(size.height / 2) });
}

/** The ground frame's mean brightness (R + G + B, 0–765) for a deterministic query. */
async function brightness(page: Page, query: string): Promise<number> {
  await page.goto(`/lookdev?${query}&quality=low`);
  await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 90_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const stats = await sharp(await page.locator('canvas').screenshot()).stats();
  return stats.channels.slice(0, 3).reduce((sum, c) => sum + c.mean, 0);
}

test.describe('live sky @live', () => {
  test('without ?t= the stars show the hero night, not the clock', async ({ page }) => {
    await openSky(page, 'seed=1&quality=low');
    expect(await skyTime(page)).toBe(new Date(heroTime).toISOString());
  });

  test('SKY-3: the moon is real: tonight\'s by default, or the one ?moon= asks for, over the hero stars', async ({ page }) => {
    const moon = (p: Page) => p.evaluate(() => window.__view?.moon ?? null);
    await openSky(page, `t=${heroTime}&seed=1&kp=5&quality=low&moon=2027-03-22T03:15:00Z`);
    expect(await skyTime(page)).toBe(new Date(heroTime).toISOString());
    const full = await moon(page);
    expect(full?.phase).toBe('full');
    expect(full?.altitude).toBeGreaterThan(15);
    // Without parameters it is tonight's moon (any phase; its lit fraction is a real number).
    await openSky(page, 'quality=low');
    const now = await moon(page);
    expect(now).not.toBeNull();
    expect(now!.illuminated).toBeGreaterThanOrEqual(0);
    expect(now!.illuminated).toBeLessThanOrEqual(1);
  });

  test('SKY-3: tonight\'s moon is in the frame even while the real one is below the horizon', async ({ page }) => {
    // 08:30 UTC on 15 Dec 2026: a waxing crescent, 30° below the horizon. Composed, it still shows: the frame is brighter than the hero night's (a new moon, not drawn).
    await halfSize(page);
    const none = await brightness(page, `t=${heroTime}&seed=1&kp=0`);
    const crescent = await brightness(page, `t=${heroTime}&seed=1&kp=0&moon=2026-12-15T08:30:00Z`);
    expect(crescent).toBeGreaterThan(none + 0.3);
  });

  test('SKY-6: ?meteor= draws a shooting star; a deterministic frame has none otherwise', async ({ page }) => {
    // The streak is thin, so count the pixels it changes rather than the frame's mean.
    await halfSize(page);
    const frame = async (query: string) => {
      await page.goto(`/lookdev?${query}&quality=low`);
      await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 90_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      return sharp(await page.locator('canvas').screenshot()).raw().toBuffer({ resolveWithObject: true });
    };
    const changed = (a: Buffer, b: Buffer, channels: number) => {
      let n = 0;
      for (let i = 0; i < a.length; i += channels) {
        if (Math.abs(a[i]! + a[i + 1]! + a[i + 2]! - (b[i]! + b[i + 1]! + b[i + 2]!)) > 90) n++;
      }
      return n;
    };
    const base = `t=${heroTime}&seed=1&kp=0`;
    const plain = await frame(base);
    const again = await frame(base);
    const meteor = await frame(`${base}&meteor=0.45`);
    expect(changed(plain.data, again.data, plain.info.channels)).toBe(0);
    expect(changed(plain.data, meteor.data, plain.info.channels)).toBeGreaterThan(20);
  });

  test('SKY-4: the aurora brightens from Kp 0 to 5 to 9', async ({ page }) => {
    // Kp changes nothing but the aurora (and its reflection), so the whole frame's brightness
    // rises with it.
    await halfSize(page);
    const k = (kp: number) => brightness(page, `t=${heroTime}&seed=1&kp=${kp}`);
    const [k0, k5, k9] = [await k(0), await k(5), await k(9)];
    expect(k5).toBeGreaterThan(k0 + 0.5);
    expect(k9).toBeGreaterThan(k5 + 0.5);
  });

  test('SKY-5: the readout names the place, the moon and the Kp the aurora shows', async ({ page }) => {
    await page.goto(`/night?t=${heroTime}&seed=1&kp=5&quality=low`);
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
    const readout = page.locator('[data-readout]');
    await expect(readout).toBeVisible();
    // The hero night has a new moon.
    await expect(readout).toHaveText(new RegExp(`${site.place}.*${site.coordinates}.*${site.moon.replace('{phase}', site.phases.new ?? 'new')}.*${site.kp.replace('{kp}', '5')}`, 'i'));
    // It fades as the view tilts up, and is out of the accessibility tree in the sky.
    await openSky(page, `t=${heroTime}&seed=1&kp=5&quality=low`);
    await expect(readout).toBeHidden();
  });

  test('SKY-5: the readout covers nothing on the ground, at any window size', async ({ page, isMobile }) => {
    test.skip(isMobile, 'The phone size is one of the sizes below');
    await page.goto(`/night?t=${heroTime}&seed=1&kp=5&quality=low`);
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
    await expect(page.locator('[data-readout] [data-part="kp"]')).toBeVisible();
    const sizes = [[1440, 900], [1920, 1080], [1280, 720], [1024, 768], [960, 540], [800, 600], [700, 500], [1440, 500], [720, 900], [390, 844], [360, 640]] as const;
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const hits = await page.evaluate(() => {
        const box = document.querySelector('[data-readout]')!.getBoundingClientRect();
        const over = (r: DOMRect) => r.width > 0 && r.right > box.left && r.left < box.right && r.bottom > box.top && r.top < box.bottom;
        return ['[data-menu]', '[data-sign] .board', '.prompt']
          .flatMap((s) => [...document.querySelectorAll(s)].filter((el) => over(el.getBoundingClientRect())).map(() => s));
      });
      expect(hits, `${width}×${height}`).toEqual([]);
      // On a phone the Kp once ran out of the readout. No part may leave the window.
      const right = await page.locator('[data-readout] [data-part]').evaluateAll((ps) => Math.max(...ps.map((p) => p.getBoundingClientRect().right)));
      expect(right, `${width}×${height}`).toBeLessThanOrEqual(width);
    }
  });

  test('SKY-4: a live visit fetches Kp once and names it; without it, Kp is left out', async ({ page }) => {
    let calls = 0;
    await page.route('**/api/kp', (route) => {
      calls += 1;
      return route.fulfill({ json: { kp: 7.33, time: '2026-12-14T18:00:00.000Z' } });
    });
    await page.goto('/night?quality=low');
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
    await expect(page.locator('[data-readout] [data-part="kp"]')).toHaveText(site.kp.replace('{kp}', '7'));
    expect(await page.evaluate(() => window.__view?.kp)).toBe(7.33);
    expect(calls).toBe(1);

    // The Worker is down (or this is `astro preview`): the aurora falls back, the readout drops Kp.
    await page.unroute('**/api/kp');
    await page.route('**/api/kp', (route) => route.fulfill({ status: 502, json: { error: 'unavailable' } }));
    await page.goto('/night?quality=low');
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
    await expect.poll(() => page.evaluate(() => window.__view?.kp)).toBeNull();
    await expect(page.locator('[data-readout] [data-part="kp"]')).toBeHidden();
    await expect(page.locator('[data-readout] [data-part="moon"]')).toBeVisible();
  });

  test('deterministic links never fetch Kp', async ({ page }) => {
    let calls = 0;
    await page.route('**/api/kp', (route) => {
      calls += 1;
      return route.abort();
    });
    await openSky(page, `t=${heroTime}&seed=1&quality=low`);
    expect(await page.evaluate(() => window.__view?.kp)).toBe(5);
    expect(calls).toBe(0);
  });

  test('SKY-7: ?t= sets the sky time', async ({ page }) => {
    const t = '2027-03-16T03:00:00.000Z';
    await openSky(page, `t=${t}&seed=1&kp=5&quality=low`);
    expect(await skyTime(page)).toBe(t);
  });
});
