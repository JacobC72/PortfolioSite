/**
 * The landing (LS, LU) in deterministic mode (SKY-7).
 * @landing tests check behaviour and run in CI too (software rendering: half-size viewport, low
 * tier, so frames are fast enough for a tilt). @visual baselines are made and checked locally.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';

const site = parse(readFileSync('src/content/site.yaml', 'utf8')) as {
  name: string;
  oneLiner: string;
  links: { email: string };
  marker: { lookUp: string; lookDown: string; downloadCv: string; getInTouch: string };
};
const heroTime = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'))?.[1] ?? '';
const QUERY = `t=${heroTime}&seed=1&kp=5`;

/** Opens the landing and waits until the live scene has replaced the poster. */
async function open(page: Page, { low = true } = {}): Promise<void> {
  if (process.env.CI) {
    const size = page.viewportSize();
    if (size) await page.setViewportSize({ width: Math.round(size.width / 2), height: Math.round(size.height / 2) });
  }
  // Headless Chromium on Linux reports the mouse where it last was, (0, 0) by default, once the
  // page loads; parallax would lean the view to the top-left corner. Start with it at the centre.
  const viewport = page.viewportSize();
  if (viewport) await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.goto(`/night?${QUERY}${low ? '&quality=low' : ''}`);
  await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
}

const place = (page: Page) => page.locator('[data-landing]');

/** Records every place the view passes through, from now on. */
async function trackPlaces(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const w = window as unknown as { __places: string[] };
    w.__places = [];
    const root = document.querySelector('[data-landing]');
    if (!root) return;
    new MutationObserver(() => w.__places.push(root.getAttribute('data-view') ?? '')).observe(root, {
      attributes: true,
      attributeFilter: ['data-view'],
    });
  });
  return () => page.evaluate(() => (window as unknown as { __places: string[] }).__places);
}

/** A synthetic one-finger swipe on the stage, from y0 to y1 (CSS pixels). */
async function swipe(page: Page, y0: number, y1: number): Promise<void> {
  await page.evaluate(
    ([a, b]: [number, number]) => {
      const stage = document.querySelector('[data-landing]');
      if (!stage) return;
      const touch = (y: number) => new Touch({ identifier: 1, target: stage, clientX: 200, clientY: y });
      stage.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(a)], changedTouches: [touch(a)], bubbles: true }));
      stage.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [touch(b)], bubbles: true }));
    },
    [y0, y1] as [number, number],
  );
}

test.describe('landing @landing', () => {
  test('LS-1: the poster shows first, then crossfades into the live canvas', async ({ page }) => {
    // Hold the scene's data back until the poster has been checked.
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    await page.route('**/scene/ground.webp', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(`/night?${QUERY}&quality=low`);
    await expect(place(page)).toHaveAttribute('data-scene', 'poster');
    await expect(page.locator('[data-poster] img')).toBeVisible();
    expect(await page.locator('[data-poster] img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(page.locator('[data-live]')).toHaveCSS('opacity', '0');
    release();
    await expect(place(page)).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
    await expect(page.locator('[data-live]')).toHaveCSS('opacity', '1');
    await expect(page.locator('[data-poster]')).toHaveCount(0);
  });

  test('LS-6: the marker is real HTML: name, one-liner and three exits', async ({ page }) => {
    await open(page);
    await expect(page.getByRole('heading', { level: 1, name: site.name })).toBeVisible();
    if (site.oneLiner) await expect(page.locator('[data-sign]').getByText(site.oneLiner)).toBeVisible();
    else await expect(page.locator('[data-sign] .name p')).toHaveCount(0);
    await expect(page.getByRole('button', { name: site.marker.lookUp, exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: site.marker.downloadCv })).toHaveAttribute('href', '/cv.pdf');
    await expect(page.getByRole('link', { name: site.marker.getInTouch })).toHaveAttribute('href', `mailto:${site.links.email}`);
  });

  test('LS-6: the text sits on the signpost card (CSS and the scene agree at rest)', async ({ page }) => {
    // "At rest" means no parallax. In CI, headless Chromium feeds the page stray input (mouse
    // events at the corner, even with the mouse placed first), so parallax is switched off the
    // way the site does it: reduced motion. Parallax itself is tested by LS-5.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    expect(await page.evaluate(() => [window.__view?.parallaxX, window.__view?.parallaxY])).toEqual([0, 0]);
    // Let the scene draw a frame or two after going live.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const { m, sizes } = await page.locator('[data-sign]').evaluate((el: HTMLElement) => {
      const box = (e: Element | null) => {
        const r = e?.getBoundingClientRect();
        return r ? [r.x, r.y, r.width, r.height].map((v) => +v.toFixed(2)) : null;
      };
      const canvas = document.querySelector('canvas');
      return {
        m: new DOMMatrix(getComputedStyle(el).transform).toFloat64Array(),
        // Everything the CSS box and the scene's projection depend on, for a useful failure message.
        sizes: {
          window: [innerWidth, innerHeight, devicePixelRatio],
          document: [document.documentElement.clientWidth, document.documentElement.clientHeight],
          stage: box(document.querySelector('[data-landing]')),
          sign: [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight],
          canvas: box(canvas),
          buffer: canvas ? [canvas.width, canvas.height] : null,
          transform: el.style.transform,
          parallax: [window.__view?.parallaxX, window.__view?.parallaxY],
        },
      };
    });
    const [m11 = 0, , , , , m22 = 0, , , , , , , m41 = 0, m42 = 0] = m;
    const why = JSON.stringify(sizes);
    // The scene must have placed the layer: no transform at all would also read as the identity.
    expect(sizes.transform, why).toMatch(/^matrix3d\(/);
    // The scene maps the layer onto the card's projected corners; at rest that is the identity.
    expect(Math.abs(m11 - 1), why).toBeLessThan(0.01);
    expect(Math.abs(m22 - 1), why).toBeLessThan(0.01);
    expect(Math.abs(m41), why).toBeLessThan(1);
    expect(Math.abs(m42), why).toBeLessThan(1);
  });

  test('LS-6: at odd window sizes the card is under its text before the scene is live, and stays put', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Sizes are set here; once is enough');
    // The poster has no card: the card's cut-out is in the text's layer until the scene is live,
    // and the scene draws its own card at that layer's rectangle.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const rect = (selector: string) =>
      page.locator(selector).evaluate((e) => {
        const r = e.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      });
    for (const size of [
      { width: 1000, height: 720 }, // narrower than the landscape poster (2.2)
      { width: 1700, height: 640 }, // wider than most laptops
      { width: 560, height: 900 }, // portrait, wider than the portrait poster (0.75)
    ]) {
      await page.setViewportSize(size);
      let release: () => void = () => undefined;
      const held = new Promise<void>((r) => (release = r));
      await page.route('**/scene/ground.webp', async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`/night?${QUERY}&quality=low`);
      await expect(place(page)).toHaveAttribute('data-scene', 'poster');
      const img = page.locator('[data-sign-cutout] img');
      await expect(img).toBeVisible();
      expect(await img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
      const cut = await rect('[data-sign-cutout] img');
      // The name sits on the top board, inside the cut-out.
      const name = await rect('[data-sign] .name');
      expect(name.left).toBeGreaterThan(cut.left);
      expect(name.right).toBeLessThan(cut.right);
      expect(name.top).toBeGreaterThan(cut.top);

      release();
      await expect(place(page)).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      // The text layer now follows the scene's card: it has not moved off the cut-out's place.
      const live = await rect('[data-sign]');
      const why = JSON.stringify({ size, cut, live });
      for (const k of ['left', 'top', 'right', 'bottom'] as const) expect(Math.abs(live[k] - cut[k]), why).toBeLessThan(2);
      // Once the crossfade is over, the scene's own card is the only one.
      await expect(page.locator('[data-sign-cutout]')).toHaveCount(0, { timeout: 5_000 });
      await page.unrouteAll();
    }
  });

  for (const how of ['wheel', 'swipe', 'button', 'prompt', 'open sky', 'key'] as const) {
    test(`LU-1: ${how} tilts the view to the sky, and the way back returns it (LU-2)`, async ({ page, isMobile }) => {
      test.skip(how === 'swipe' && !isMobile, 'Swipes are a touch gesture');
      await open(page);
      const places = await trackPlaces(page);
      if (how === 'wheel') await page.mouse.wheel(0, 300);
      if (how === 'swipe') await swipe(page, 600, 200);
      if (how === 'button') await page.getByRole('button', { name: site.marker.lookUp, exact: true }).click();
      if (how === 'prompt') await page.locator('[data-prompt]').click();
      if (how === 'open sky') {
        // Right of the prompt, over the hills: nothing there but the view.
        const { width, height } = page.viewportSize()!;
        await page.mouse.click(width * 0.92, height * 0.5);
      }
      if (how === 'key') await page.keyboard.press('ArrowUp');
      await expect(place(page)).toHaveAttribute('data-view', 'sky', { timeout: 20_000 });
      expect(await places()).toEqual(['rising', 'sky']);
      expect(await page.evaluate(() => window.__view?.lift)).toBe(1);
      await expect(page.locator('[data-prompt]')).toBeHidden();

      // Back down the same way (the button for the clicks).
      if (how === 'wheel') {
        await page.waitForTimeout(300); // a new wheel gesture
        await page.mouse.wheel(0, -300);
      }
      if (how === 'swipe') await swipe(page, 200, 600);
      if (how === 'button' || how === 'prompt' || how === 'open sky') await page.getByRole('button', { name: site.marker.lookDown }).click();
      if (how === 'key') await page.keyboard.press('ArrowDown');
      await expect(place(page)).toHaveAttribute('data-view', 'ground', { timeout: 20_000 });
      expect(await page.evaluate(() => window.__view?.lift)).toBe(0);
    });
  }

  test('LU-1: the tilt is eased and takes 1.2 to 2 seconds', async ({ page }) => {
    test.skip(!!process.env.CI, 'Software rendering is too slow to time frames');
    await open(page);
    const samples = await page.evaluate(async () => {
      const out: [number, number][] = [];
      const start = performance.now();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
      await new Promise<void>((done) => {
        const tick = () => {
          out.push([(performance.now() - start) / 1000, window.__view?.lift ?? 0]);
          if ((window.__view?.lift ?? 0) >= 1) done();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      return out;
    });
    const seconds = samples.at(-1)?.[0] ?? 0;
    expect(seconds).toBeGreaterThan(1.2);
    expect(seconds).toBeLessThan(2.2);
    // Eased: slow to start (a linear tilt would be about 10% along after a tenth of the time).
    const early = samples.find(([s]) => s > seconds * 0.1)?.[1] ?? 1;
    expect(early).toBeLessThan(0.06);
  });

  test('LU-3: constellation lines draw in after the tilt, then the names fade in', async ({ page }) => {
    await open(page);
    const label = page.locator('[data-sky] .label').first();
    await page.keyboard.press('ArrowUp');
    await expect(place(page)).toHaveAttribute('data-view', 'rising');
    await expect(label).toHaveCSS('opacity', '0');
    await expect(place(page)).toHaveAttribute('data-view', 'sky', { timeout: 20_000 });
    await expect(label).toHaveCSS('opacity', '1', { timeout: 10_000 });
    const offsets = await page.locator('[data-sky] line').evaluateAll((ls) => ls.map((l) => getComputedStyle(l).strokeDashoffset));
    expect(offsets.length).toBeGreaterThan(0);
    for (const o of offsets) expect(parseFloat(o)).toBe(0);
  });

  test('LU-4: the wheel is hijacked on the landing only, never inside a scrollable panel', async ({ page }) => {
    const wheel = (selector: string) =>
      page.evaluate((sel) => {
        const target = document.querySelector(sel) ?? document.body;
        const e = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true });
        target.dispatchEvent(e);
        return e.defaultPrevented;
      }, selector);
    await open(page);
    expect(await wheel('[data-landing]')).toBe(true);
    await page.evaluate(() => {
      const panel = document.createElement('div');
      panel.dataset.scrollable = '';
      panel.id = 'panel';
      document.querySelector('[data-landing]')?.append(panel);
    });
    expect(await wheel('#panel')).toBe(false);
    await page.goto(`/lookdev?${QUERY}&quality=low`);
    expect(await wheel('main')).toBe(false);
  });

  test('LS-5: the mouse shifts the view slightly', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones use the device tilt');
    await open(page);
    const size = page.viewportSize() ?? { width: 1440, height: 900 };
    await page.mouse.move(size.width - 5, size.height / 2);
    await expect.poll(() => page.evaluate(() => window.__view?.parallaxX ?? 0)).toBeGreaterThan(0.5);
  });
});

test.describe('landing with reduced motion @landing', () => {
  test.use({ reducedMotion: 'reduce' });

  test('LU-5: looking up is a crossfade, never a camera move', async ({ page }) => {
    await open(page);
    const samples = await page.evaluate(async () => {
      const out: { lift: number; curtain: number }[] = [];
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
      const root = document.querySelector<HTMLElement>('[data-landing]');
      await new Promise<void>((done) => {
        const tick = () => {
          out.push({ lift: window.__view?.lift ?? 0, curtain: Number(root?.style.getPropertyValue('--curtain') || 0) });
          if (root?.dataset.view === 'sky') done();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      return out;
    });
    expect(samples.every((s) => s.lift === 0 || s.lift === 1)).toBe(true);
    expect(Math.max(...samples.map((s) => s.curtain))).toBeGreaterThan(0.9);
    await expect(place(page)).toHaveAttribute('data-view', 'sky');
  });

  test('LS-5: no parallax with reduced motion', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Phones use the device tilt');
    await open(page);
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.__view?.parallaxX ?? 0)).toBe(0);
  });
});

test.describe('landing screenshots @visual', () => {
  test('the ground', async ({ page }) => {
    await open(page, { low: false });
    await page.waitForTimeout(1000); // the crossfade
    await expect(page).toHaveScreenshot('landing-ground.png');
  });

  test('the sky', async ({ page }) => {
    await open(page, { low: false });
    await page.keyboard.press('ArrowUp');
    await expect(place(page)).toHaveAttribute('data-view', 'sky', { timeout: 20_000 });
    await expect(page.locator('[data-sky] .label').last()).toHaveCSS('opacity', '1', { timeout: 10_000 });
    await expect(page).toHaveScreenshot('landing-sky.png');
  });
});
