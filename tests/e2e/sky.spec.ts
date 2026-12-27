/**
 * Sky navigation (SN) in deterministic mode (SKY-7), at laptop and phone sizes.
 * Stage 2: the constellations follow the camera, labels on hover and tap (SN-2), the hidden
 * keyboard list (SN-5). Stage 3: the glide, panels and history (SN-3, SN-4), direct visits
 * (PG-3), reduced motion. The @sky tests run in CI; the @visual baselines are checked locally.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

const heroTime = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'))?.[1] ?? '';
const QUERY = `t=${heroTime}&seed=1&kp=5&quality=low`;

/** Opens a sky route and waits until the live scene has replaced the poster. */
async function open(page: Page, path = '/sky'): Promise<void> {
  const viewport = page.viewportSize();
  if (viewport) await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.goto(`${path}?${QUERY}`);
  // Content pages start the scene on the first input (client:interaction): a key that does nothing.
  await page.keyboard.press('Shift');
  await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
}

/** Lets the scene draw a couple of frames. */
const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** An element's centre on screen. */
const centre = (l: Locator) =>
  l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2] as [number, number];
  });

declare global {
  interface Window {
    /** The zoom each frame from just before a star is opened (recordZoom). */
    __zoomLog?: { start: number; end: number; values: number[]; curtain: number };
  }
}

/**
 * Records the fly-to's zoom every frame until it reaches 1, and how long it took on the stage's
 * clock: like the stage, each frame counts for at most 0.1 s. (Software rendering under parallel
 * tests can take longer than that per frame, which stretches the glide in wall time.)
 */
const recordZoom = (page: Page) =>
  page.evaluate(() => {
    const log = (window.__zoomLog = { start: 0, end: 0, values: [] as number[], curtain: 0 });
    const root = document.querySelector<HTMLElement>('[data-landing]');
    let last = 0;
    let clock = 0;
    const loop = (t: number) => {
      if (last) clock += Math.min(100, t - last);
      last = t;
      const z = window.__view?.focus.zoom ?? 0;
      log.values.push(z);
      log.curtain = Math.max(log.curtain, Number(root?.style.getPropertyValue('--curtain') || 0));
      if (z > 0 && !log.start) log.start = clock || 1e-6;
      if (z >= 1) log.end = clock;
      else requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });

/** Opens a star: a click, or two taps on touch (the first shows its label). */
async function openStar(s: Locator, isMobile: boolean): Promise<void> {
  if (isMobile) await s.tap();
  if (isMobile) await s.tap();
  else await s.click();
}

const tip = (page: Page) => page.locator('[data-tip]');
/** A star clear of the key (a row along the top) and the edges. */
const star = (page: Page) => page.locator('[data-star="/research/formality-bias"]');
const name = (page: Page) => page.locator('[data-sky] .label[data-constellation="research"]');

test.describe('sky layer @sky', () => {
  test('SN-2: the constellations stay on the sky as the view moves', async ({ page }) => {
    // Reduced motion keeps parallax still until the test moves it (see the LS-6 at-rest test).
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await frames(page);
    const size = page.viewportSize() ?? { width: 1440, height: 900 };
    const s = star(page);
    // At rest the sky region is the screen: a star sits at its fractions of the viewport.
    const uv = ((await s.getAttribute('data-uv')) ?? '').split(' ').map(Number);
    const [x0, y0] = await centre(s);
    expect(Math.abs(x0 - (uv[0] ?? 0) * size.width)).toBeLessThan(1.5);
    expect(Math.abs(y0 - (uv[1] ?? 0) * size.height)).toBeLessThan(1.5);
    // The scene placed it (a translate from its CSS place, not a layout move), with no transform
    // on the layer.
    expect(await s.evaluate((el) => el.style.translate)).toMatch(/^calc\(/);
    expect(await page.locator('[data-sky]').evaluate((el) => getComputedStyle(el).transform)).toBe('none');

    // Lean the view: the star moves with the sky, and its lines still meet it.
    await page.evaluate(() => {
      if (window.__view) window.__view.parallaxX = window.__view.parallaxY = 1;
    });
    await expect.poll(async () => Math.hypot(...(await centre(s)).map((v, i) => v - [x0, y0][i]!))).toBeGreaterThan(3);
    await frames(page);
    const [x1, y1] = await centre(s);
    const ends = await page
      .locator('[data-sky] line[data-constellation="research"]')
      .evaluateAll((ls) => ls.flatMap((l) => [['x1', 'y1'], ['x2', 'y2']].map(([a, b]) => [Number(l.getAttribute(a!)), Number(l.getAttribute(b!))])));
    expect(Math.min(...ends.map(([x, y]) => Math.hypot(x! - x1, y! - y1)))).toBeLessThan(1.5);
  });

  test('SN-2: hover (or a first tap) shows a star\'s title and summary; then it opens', async ({ page, isMobile }) => {
    await open(page);
    const s = star(page);
    const [title, summary, href] = await Promise.all([s.getAttribute('data-title'), s.getAttribute('data-summary'), s.getAttribute('data-star')]);
    if (isMobile) await s.tap();
    else await s.hover();
    await expect(tip(page)).toBeVisible();
    await expect(tip(page)).toContainText(title ?? '');
    await expect(tip(page)).toContainText(summary ?? '');
    await expect(s).toHaveClass(/active/);
    expect(new URL(page.url()).pathname).toBe('/sky');
    if (isMobile) await s.tap();
    else await s.click();
    await expect(page).toHaveURL(new RegExp(`${href}(\\?|$)`));
  });

  test('SN-2: a constellation name shows its description, brightens its lines and opens its section', async ({ page, isMobile }) => {
    await open(page);
    const n = name(page);
    const description = (await n.getAttribute('data-summary')) ?? '';
    if (isMobile) await n.tap();
    else await n.hover();
    await expect(tip(page)).toContainText(description);
    const hot = await page.locator('[data-sky] line.hot').evaluateAll((ls) => ls.map((l) => l.getAttribute('data-constellation')));
    expect(hot.length).toBeGreaterThan(0);
    expect(new Set(hot)).toEqual(new Set(['research']));
    if (isMobile) await n.tap();
    else await n.click();
    await expect(page).toHaveURL(/\/research(\?|$)/);
  });

  test('SN-5: Tab reaches every star and section, ringed and labelled on the sky', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Keyboard navigation is checked at the laptop size');
    await open(page);
    const links = page.locator('[data-sky-nav] a');
    const count = await links.count();
    expect(count).toBe((await page.locator('[data-sky] [data-star], [data-sky] [data-section]').count()));
    const hrefs = await links.evaluateAll((ls) => ls.map((l) => l.getAttribute('href') ?? ''));
    await page.locator('[data-look-down]').focus();
    // One key press and one in-page read per link: on CI's software renderer every round trip
    // waits behind a frame, and six separate assertions per link outran even 6 minutes.
    for (const href of hrefs) {
      await page.keyboard.press('Tab');
      await expect
        .poll(() =>
          page.evaluate((h) => {
            const target = document.querySelector<HTMLElement>(`[data-sky] [data-star="${h}"], [data-sky] [data-section="${h}"]`);
            const tipEl = document.querySelector<HTMLElement>('[data-tip]');
            const star = target?.hasAttribute('data-star');
            return {
              focused: document.activeElement?.getAttribute('href') ?? null,
              ringed: target?.classList.contains('focused') ?? false,
              tip: !!tipEl && !tipEl.hidden,
              titled: !star || (tipEl?.textContent ?? '').includes(target?.getAttribute('data-title') ?? ''),
              ring: !star || (target ? getComputedStyle(target, '::after').borderTopStyle : '') === 'solid',
            };
          }, href),
        )
        .toEqual({ focused: href, ringed: true, tip: true, titled: true, ring: true });
    }
  });

  test('SN-3: opening a star glides to it in 1.2–2 s, at its URL, with focus in its panel', async ({ page, isMobile }) => {
    await open(page);
    const s = star(page);
    const href = (await s.getAttribute('data-star')) ?? '';
    await recordZoom(page);
    await openStar(s, isMobile);
    await expect(page).toHaveURL(new RegExp(`${href}(\\?|$)`));
    const panel = page.locator(`[data-panel="${href}"]`);
    await expect(panel).toBeVisible();
    await expect(panel).toBeFocused();
    await expect.poll(() => page.evaluate(() => window.__zoomLog?.end ?? 0)).toBeGreaterThan(0);
    const { start, end, values } = await page.evaluate(() => window.__zoomLog!);
    expect((end - start) / 1000).toBeGreaterThan(1.2);
    expect((end - start) / 1000).toBeLessThan(2);
    // A glide, not a cut: the zoom passed through the middle.
    expect(values.some((z) => z > 0.2 && z < 0.8)).toBe(true);
    // The star sits beside the panel, not under it.
    const [x] = await centre(s);
    const box = await panel.boundingBox();
    if (!isMobile && box) expect(x).toBeLessThan(box.x);
    if (isMobile && box) expect((await centre(s))[1]).toBeLessThan(box.y);
  });

  test('SN-2: with a panel open, a hovered star stays under the cursor and its label stays shown', async ({ page, isMobile }) => {
    test.skip(isMobile, 'hover is a mouse behaviour');
    await open(page);
    await star(page).click();
    await expect.poll(() => page.evaluate(() => window.__view?.focus.zoom ?? 0)).toBe(1);
    // Another star, zoomed in, so far from its CSS place: the hover's scale used to multiply that
    // offset, throwing the star from under the cursor and back.
    const other = page.locator('[data-star="/research/multimodal-rag"]');
    const [x, y] = await centre(other);
    await page.mouse.move(x, y, { steps: 4 });
    await expect(tip(page)).toBeVisible();
    for (let i = 0; i < 6; i++) await page.mouse.move(x + (i % 2 ? 3 : -3), y + (i % 3) - 1);
    await frames(page);
    await expect(tip(page)).toBeVisible();
    const [x2, y2] = await centre(other);
    expect(Math.hypot(x2 - x, y2 - y)).toBeLessThan(2);
  });

  test('SN-2: flown in to a star, no name shows under the key or the menu', async ({ page, isMobile }) => {
    await open(page);
    await expect(page.locator('.label.covered')).toHaveCount(0); // none is hidden at rest
    await openStar(page.locator('[data-star="/research/formality-bias"]'), isMobile);
    await expect.poll(() => page.evaluate(() => window.__view?.focus.zoom ?? 0)).toBe(1);
    await frames(page);
    const under = await page.evaluate(() => {
      const bars = [...document.querySelectorAll('[data-key], [data-menu]')].map((e) => e.getBoundingClientRect());
      return [...document.querySelectorAll('.label')]
        .filter((l) => {
          const r = l.getBoundingClientRect();
          const over = bars.some((b) => r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom);
          return over && getComputedStyle(l).visibility === 'visible';
        })
        .map((l) => l.textContent);
    });
    expect(under).toEqual([]);
  });

  for (const how of ['close', 'Escape', 'Back'] as const) {
    test(`SN-4: ${how} returns to /sky, zoomed out, with focus on the star's link`, async ({ page, isMobile }) => {
      await open(page);
      const s = star(page);
      const href = (await s.getAttribute('data-star')) ?? '';
      await openStar(s, isMobile);
      await expect(page.locator('[data-panel]')).toBeFocused();
      const length = await page.evaluate(() => history.length);
      if (how === 'close') await page.locator('[data-panel-close]').click();
      else if (how === 'Escape') await page.keyboard.press('Escape');
      else await page.goBack();
      await expect(page).toHaveURL(/\/sky(\?|$)/);
      await expect(page.locator('[data-panel]')).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => window.__view?.focus.zoom)).toBe(0);
      await expect(page.locator(`[data-sky-nav] [data-nav="${href}"]`)).toBeFocused();
      // Closing went back through history rather than adding to it.
      expect(await page.evaluate(() => history.length)).toBe(length);
      await page.goForward();
      await expect(page.locator(`[data-panel="${href}"]`)).toBeVisible();
    });
  }

  test('SN-2, SN-4: after closing by tap or click, the star opens again in the usual taps', async ({ page, isMobile }) => {
    // Closing returns focus to the star's link; that once showed its label, and the next tap's
    // focus change made Chrome drop the click, so a phone needed three taps (found on the preview).
    await open(page);
    const s = star(page);
    const href = (await s.getAttribute('data-star')) ?? '';
    await openStar(s, isMobile);
    await expect(page.locator(`[data-panel="${href}"]`)).toBeFocused();
    const close = page.locator('[data-panel-close]');
    if (isMobile) await close.tap();
    else await close.click();
    await expect(page).toHaveURL(/\/sky(\?|$)/);
    await expect.poll(() => page.evaluate(() => window.__view?.focus.zoom)).toBe(0);
    await expect(page.locator(`[data-sky-nav] [data-nav="${href}"]`)).toBeFocused();
    await expect(tip(page)).toBeHidden();
    await openStar(s, isMobile);
    await expect(page).toHaveURL(new RegExp(`${href}(\\?|$)`));
    await expect(page.locator(`[data-panel="${href}"]`)).toBeVisible();
  });

  test('SN-3: opening another star from a section swaps the panel without adding history', async ({ page, isMobile }) => {
    await open(page);
    await openStar(name(page), isMobile);
    await expect(page).toHaveURL(/\/research(\?|$)/);
    const length = await page.evaluate(() => history.length);
    const entry = page.locator('[data-panel="/research"] .entries a').first();
    const href = new URL((await entry.getAttribute('href')) ?? '', page.url()).pathname;
    await entry.click();
    await expect(page).toHaveURL(new RegExp(`${href}(\\?|$)`));
    await expect(page.locator('[data-panel]')).toHaveCount(1);
    await expect(page.locator(`[data-panel="${href}"]`)).toBeFocused();
    expect(await page.evaluate(() => history.length)).toBe(length);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/sky(\?|$)/);
  });

  test('LU: looking up and down swaps /night and /sky without adding history; down closes a panel', async ({ page, isMobile }) => {
    await open(page, '/night');
    const length = await page.evaluate(() => history.length);
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-view', 'sky');
    await expect(page).toHaveURL(/\/sky\?/);
    await openStar(star(page), isMobile);
    await expect(page.locator('[data-panel]')).toBeVisible();
    // Scroll, or swipe down, over the sky (on the phone the sheet covers the way-back button).
    const size = page.viewportSize() ?? { width: 1440, height: 900 };
    if (isMobile) {
      await page.evaluate((y) => {
        const target = document.elementFromPoint(12, y) ?? document.body;
        const touch = (clientY: number) => new Touch({ identifier: 1, target, clientX: 12, clientY });
        target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(y)], changedTouches: [touch(y)] }));
        target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(y + 120)] }));
      }, size.height * 0.1);
    } else {
      await page.mouse.move(12, size.height * 0.2);
      await page.mouse.wheel(0, -120);
    }
    await expect(page.locator('[data-panel]')).toHaveCount(0);
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-view', 'ground');
    await expect(page).toHaveURL(/\/night(\?|$)/);
    expect(new URL(page.url()).pathname).toBe('/night');
    expect(await page.evaluate(() => history.length)).toBe(length + 1);
  });

  test('PG-3: a direct visit starts flown in to the star, panel open, over a sky poster', async ({ page, request }) => {
    const href = '/research/formality-bias';
    const html = await (await request.get(href)).text();
    expect(html).toContain('/poster/sky-landscape.avif');
    expect(html).not.toContain('/poster/landscape.avif');
    for (const f of ['sky-landscape.avif', 'sky-portrait.avif', 'sky-landscape.webp', 'sky-portrait.webp']) {
      expect((await request.get(`/poster/${f}`)).status()).toBe(200);
    }
    await open(page, href);
    await expect(page.locator(`[data-panel="${href}"]`)).toBeVisible();
    expect(await page.evaluate(() => window.__view?.focus.zoom)).toBe(1);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/sky(\?|$)/);
    await expect.poll(() => page.evaluate(() => window.__view?.focus.zoom)).toBe(0);
  });

  test('SN-3, SN-5: Enter on a star in the list opens it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Keyboard navigation is checked at the laptop size');
    await open(page);
    const href = (await star(page).getAttribute('data-star')) ?? '';
    await page.locator(`[data-sky-nav] [data-nav="${href}"]`).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${href}(\\?|$)`));
    await expect(page.locator(`[data-panel="${href}"]`)).toBeFocused();
  });

  test('LU-5: with reduced motion, opening a star fades instead of gliding', async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await recordZoom(page);
    await openStar(star(page), isMobile);
    await expect.poll(() => page.evaluate(() => window.__zoomLog?.end ?? 0)).toBeGreaterThan(0);
    const { values, curtain } = await page.evaluate(() => window.__zoomLog!);
    expect(values.every((z) => z === 0 || z === 1)).toBe(true);
    expect(curtain).toBeGreaterThan(0.5);
    await expect(page.locator('[data-panel]')).toBeVisible();
  });

  test('SN-6: the key covers no star or name, at any window size', async ({ page, isMobile }) => {
    // In a half-size window a key in the corner covered Path's first star. The key is a row along
    // the top now; check it against every star and name across common window sizes.
    test.skip(isMobile, 'The phone size is one of the sizes below');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const sizes = [[1440, 900], [1920, 1080], [1280, 720], [1024, 768], [960, 540], [800, 600], [1440, 500], [720, 900], [390, 844]] as const;
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await frames(page);
      await frames(page);
      // The corner menu (SW-1) shares the top with the key: neither may cover the sky's content.
      const hits = await page.evaluate(() => {
        const boxes = ['[data-key]', '[data-menu]'].map((s) => document.querySelector(s)!.getBoundingClientRect());
        const over = (r: DOMRect) => boxes.some((b) => r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom);
        return [...document.querySelectorAll<HTMLElement>('[data-sky] [data-star], [data-sky] .label[data-section]')]
          .filter((el) => over(el.getBoundingClientRect()))
          .map((el) => el.dataset.star ?? el.dataset.section);
      });
      expect(hits, `${width}×${height}`).toEqual([]);
    }
  });

  test('SN-5: the star list is out of reach on the ground', async ({ page }) => {
    await open(page, '/night');
    const nav = page.locator('[data-sky-nav]');
    await expect(nav).toHaveAttribute('inert', '');
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-view', 'sky');
    await expect(nav).not.toHaveAttribute('inert', '');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-view', 'ground');
    await expect(nav).toHaveAttribute('inert', '');
  });
});

// Reduced motion keeps parallax still, so each shot is the same frame every run.
test.describe('sky screenshots @visual', () => {
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }));

  test('the sky with a star\'s label showing', async ({ page, isMobile }) => {
    await open(page);
    await expect(name(page)).toHaveCSS('opacity', '1', { timeout: 10_000 });
    if (isMobile) await star(page).tap();
    else await star(page).hover();
    await expect(tip(page)).toBeVisible();
    await frames(page);
    await expect(page).toHaveScreenshot('sky-label.png');
  });

  test('an open panel', async ({ page }) => {
    await open(page, '/research/formality-bias');
    await expect(page.locator('[data-panel]')).toBeVisible();
    await frames(page);
    await expect(page).toHaveScreenshot('sky-panel.png');
  });
});
