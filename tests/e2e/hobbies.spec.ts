/**
 * The Hobbies pages (BW-1, BW-2), phase 6, in deterministic mode (SKY-7), at laptop and phone sizes:
 * figures per hobby, and featured activities that open at their hobby's star with Back to it.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

const heroTime = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'))?.[1] ?? '';
const QUERY = `t=${heroTime}&seed=1&kp=5&quality=low`;
const ACTIVITY = '/hobbies/hiking/mam-tor';

/** Opens a content page and starts its scene (client:interaction) with a key that does nothing. */
async function open(page: Page, path: string): Promise<void> {
  await page.goto(`${path}?${QUERY}`);
  await page.keyboard.press('Shift');
  await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
}

/** Waits for `l`, then for its panel to finish sliding in. With software drawing the slide outlasts a
 * tap's aim, so the click lands beside the button; and a scroll during it moves the stage, not the panel. */
async function settled(page: Page, l: Locator): Promise<void> {
  await l.waitFor();
  await page.locator('[data-panel]').evaluate((p) => Promise.all(p.getAnimations().map((a) => a.finished)).then(() => undefined));
}

async function pressSettled(page: Page, l: Locator, isMobile: boolean): Promise<void> {
  await settled(page, l);
  await (isMobile ? l.tap() : l.click());
}

const panel = (page: Page, href: string) => page.locator(`[data-panel="${href}"]`);
const pathOf = (page: Page) => new URL(page.url()).pathname;
const focus = (page: Page) => page.evaluate(() => window.__view?.focus);

test.describe('hobbies @hobbies', () => {
  test('BW-1: /hobbies has a card per hobby with its figures; Spanish has none', async ({ page }) => {
    await page.goto(`/hobbies?${QUERY}`);
    const cards = panel(page, '/hobbies').locator('[data-entries="cards"] .card');
    await expect(cards).toHaveCount(5);
    await expect(cards.locator('.figure-value')).toHaveCount(4);
    const spanish = panel(page, '/hobbies').locator('a.card[href="/hobbies/spanish"]');
    await expect(spanish).toBeVisible();
    await expect(spanish.locator('.card-figure')).toHaveCount(0);
  });

  test('BW-1: a hobby shows all-time and newest-year figures, then its activities', async ({ page }) => {
    await page.goto(`/hobbies/hiking?${QUERY}`);
    const hiking = panel(page, '/hobbies/hiking');
    expect(await hiking.locator('[data-figures]').evaluateAll((g) => g.map((e) => e.getAttribute('data-figures')))).toEqual(['All time', '2026']);
    await expect(hiking.locator('[data-figures] dd')).toHaveCount(8);
    // Newest first.
    expect(await hiking.locator('a.card').evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual([
      '/hobbies/hiking/moel-siabod-snowdon',
      '/hobbies/hiking/lake-district',
      '/hobbies/hiking/mam-tor',
    ]);
    // Neither figures nor an empty heading where there is nothing to show.
    await page.goto(`/hobbies/spanish?${QUERY}`);
    await expect(panel(page, '/hobbies/spanish').locator('h1')).toBeVisible();
    await expect(panel(page, '/hobbies/spanish').locator('[data-figures], .part, .figures-note')).toHaveCount(0);
  });

  test("BW-2: an activity opens in place at its hobby's star; Back returns to the hobby, Close to the sky", async ({ page, isMobile }) => {
    const press = (l: Locator) => pressSettled(page, l, isMobile);
    await open(page, '/hobbies/hiking');
    const star = await focus(page);
    expect(star?.zoom).toBe(1);
    // A mark on the window: a reload would lose it.
    await page.evaluate(() => ((window as unknown as { __mark: number }).__mark = 1));
    await press(panel(page, '/hobbies/hiking').locator(`a.card[href="${ACTIVITY}"]`));
    await expect(panel(page, ACTIVITY)).toBeFocused();
    expect(pathOf(page)).toBe(ACTIVITY);
    expect(await focus(page)).toEqual(star);
    await expect(panel(page, ACTIVITY).locator('.metrics dd')).toHaveText(['12.2 km', '490 m', '2 h 44 min']);

    const back = panel(page, ACTIVITY).locator('[data-panel-back]');
    await expect(back).toHaveText(/Back to\s+Hiking/);
    await press(back);
    await expect(panel(page, '/hobbies/hiking')).toBeVisible();
    expect(pathOf(page)).toBe('/hobbies/hiking');

    await press(panel(page, '/hobbies/hiking').locator(`a.card[href="${ACTIVITY}"]`));
    await press(panel(page, ACTIVITY).locator('[data-panel-close]'));
    await expect(page.locator('[data-panel]')).toHaveCount(0);
    expect(pathOf(page)).toBe('/sky');
    // SN-4: an activity has no star, so focus returns to its hobby's.
    await expect(page.locator('[data-nav="/hobbies/hiking"]')).toBeFocused();
    expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(1);
  });

  test("BW-2, PG-3: a direct visit to an activity starts at its hobby's star", async ({ page }) => {
    await open(page, '/hobbies/hiking');
    const star = await focus(page);
    await open(page, ACTIVITY);
    await expect(panel(page, ACTIVITY).locator('h1')).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);
    expect(await focus(page)).toEqual(star);
  });

  test('BW-2, PG-4: the plain view has each activity in full under its hobby', async ({ page }) => {
    await page.goto('/plain/hobbies');
    await expect(page.locator('#hobbies-hiking > article h4.title')).toHaveCount(3);
    await expect(page.locator('#hobbies-running > article h4.title')).toHaveCount(1);
    await expect(page.locator('#activity-mam-tor .metrics dd').first()).toHaveText('12.2 km');
  });

  test.describe('the trail view', () => {
    const trail = (page: Page) => page.locator('[data-trail="mam-tor"]');
    const frames = (page: Page) => trail(page).locator('canvas').evaluate((c: HTMLCanvasElement) => Number(c.dataset.frames ?? 0));
    const still = (page: Page) => trail(page).locator('img').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0);
    /** The canvas as the visitor sees it, once it has stopped moving. */
    const picture = async (page: Page) => {
      let last = -1;
      await expect.poll(async () => { const was = last; last = await frames(page); return was === last; }, { intervals: [250] }).toBe(true);
      return (await trail(page).locator('canvas').screenshot()).toString('base64');
    };

    test('BW-3: loads and draws only once it scrolls into view, then stops rendering', async ({ page }) => {
      const loaded: string[] = [];
      page.on('request', (r) => loaded.push(new URL(r.url()).pathname));
      // A short window, so the trail starts below the panel's fold.
      await page.setViewportSize({ width: page.viewportSize()?.width ?? 0, height: 420 });
      await page.goto(ACTIVITY);
      await page.waitForLoadState('networkidle');
      expect(loaded.filter((p) => /trail-view|mam-tor\.(bin|json)/.test(p))).toEqual([]);
      await expect(trail(page)).not.toHaveAttribute('data-state');
      await trail(page).scrollIntoViewIfNeeded();
      await expect(trail(page)).toHaveAttribute('data-state', 'drawing');
      await expect(trail(page)).toHaveAttribute('data-state', 'done');
      expect(await frames(page)).toBeGreaterThan(5);
      await page.waitForTimeout(300);
      const rested = await frames(page);
      await page.waitForTimeout(700);
      expect(await frames(page)).toBe(rested);
    });

    test('BW-2: a sideways drag and the buttons turn it; an upward swipe still scrolls the panel', async ({ page, isMobile }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      // Short enough that the panel has further to scroll once the trail is in view.
      await page.setViewportSize({ width: page.viewportSize()?.width ?? 0, height: 640 });
      await page.goto(ACTIVITY);
      await trail(page).locator('.frame').scrollIntoViewIfNeeded();
      await expect(trail(page)).toHaveAttribute('data-state', 'done');
      const canvas = trail(page).locator('canvas');
      const first = await picture(page);
      // The first input also starts the scene, so on a busy machine a turned frame can take seconds.
      const drawnSince = (count: number) => expect.poll(() => frames(page), { timeout: 30_000 }).toBeGreaterThan(count);
      let drawn = await frames(page);
      const box = await canvas.boundingBox();
      if (!box) throw new Error('No canvas');
      const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
      const cdp = await page.context().newCDPSession(page);
      const scrollTop = () => page.locator('[data-panel]').evaluate((p) => p.scrollTop);
      const before = await scrollTop();
      /** Eight touch moves of (dx, dy) from the canvas's middle. */
      const swipe = async (dx: number, dy: number) => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + i * dx, y: y + i * dy }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      if (isMobile) {
        // The drag is ours, not the browser's: else its leftover fling swallows the next tap, at times.
        await page.evaluate(() => addEventListener('touchmove', (e) => (document.body.dataset.ours = String(e.defaultPrevented))));
        await swipe(10, 0);
        await expect(page.locator('body')).toHaveAttribute('data-ours', 'true');
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 80, y, { steps: 8 });
        await page.mouse.up();
      }
      await drawnSince(drawn);
      const dragged = await picture(page);
      expect(dragged).not.toBe(first);
      expect(await scrollTop()).toBe(before);

      const right = trail(page).locator('[data-turn="1"]');
      drawn = await frames(page);
      await (isMobile ? right.tap() : right.click());
      await drawnSince(drawn);
      expect(await picture(page)).not.toBe(dragged);

      const rested = await frames(page);
      expect(await page.locator('[data-panel]').evaluate((p) => p.scrollHeight - p.clientHeight - p.scrollTop)).toBeGreaterThan(20);
      if (isMobile) await swipe(0, -10);
      else {
        await page.mouse.move(x, y);
        await page.mouse.wheel(0, 60);
      }
      // Slow for the same reason: with software drawing the wheel took 8.6 s to reach the page.
      await expect.poll(scrollTop, { timeout: 30_000 }).toBeGreaterThan(before);
      expect(await frames(page)).toBe(rested);
    });

    test('BW-3: reduced motion shows the finished trail at once', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(ACTIVITY);
      await trail(page).locator('.frame').scrollIntoViewIfNeeded();
      await expect(trail(page)).toHaveAttribute('data-state', 'done');
      await page.waitForTimeout(500);
      // The first frame, and one more if the observer reports the canvas's size after it.
      expect(await frames(page)).toBeLessThanOrEqual(2);
    });

    test('BW-2: also runs in a panel opened in place, each time it is opened', async ({ page, isMobile }) => {
      const press = (l: Locator) => pressSettled(page, l, isMobile);
      await open(page, '/hobbies/hiking');
      for (let i = 0; i < 2; i++) {
        await press(panel(page, '/hobbies/hiking').locator(`a.card[href="${ACTIVITY}"]`));
        await settled(page, trail(page));
        await trail(page).locator('.frame').scrollIntoViewIfNeeded();
        await expect(trail(page)).toHaveAttribute('data-state', 'done');
        await press(panel(page, ACTIVITY).locator('[data-panel-back]'));
        await expect(panel(page, '/hobbies/hiking')).toBeVisible();
      }
    });

    test('without WebGL the still stays, with its text alternative', async ({ page }) => {
      await page.addInitScript(() => {
        HTMLCanvasElement.prototype.getContext = () => null;
      });
      await page.goto(ACTIVITY);
      await trail(page).locator('.frame').scrollIntoViewIfNeeded();
      await expect(trail(page)).toHaveAttribute('data-state', 'failed');
      await expect.poll(() => still(page)).toBe(true);
      await expect(trail(page).locator('img')).toHaveAttribute('alt', /Mam Tor.*12\.2 km.*490 m.*2 h 44 min/);
      await expect(trail(page).locator('canvas')).toHaveCSS('opacity', '0');
      await expect(trail(page).locator('[data-turn]').first()).toBeHidden();
    });

    test('PG-4: the plain view has the four stills, no canvas, and the terrain credit', async ({ page }) => {
      await page.goto('/plain/hobbies');
      const stills = page.locator('img[src^="/trails/"]');
      await expect(stills).toHaveCount(4);
      for (const img of await stills.all()) {
        await img.scrollIntoViewIfNeeded();
        await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1280);
      }
      await expect(page.locator('canvas, [data-turn]')).toHaveCount(0);
      await expect(page.locator('footer')).toContainText('Contains OS data © Crown copyright');
      await expect(page.locator('footer')).toContainText('ESA/Gaia/DPAC');
      await expect(page.locator('footer a[rel="license"]')).toHaveText('CC BY-SA 3.0 IGO');
    });

    test.describe('without JavaScript', () => {
      test.use({ javaScriptEnabled: false });
      test('the still shows, and no dead buttons', async ({ page }) => {
        await page.goto(ACTIVITY);
        await trail(page).locator('img').scrollIntoViewIfNeeded();
        await expect(trail(page).locator('img')).toBeVisible();
        await expect(trail(page).locator('[data-turn]').first()).toBeHidden();
        await expect(trail(page)).toContainText('Contains OS data');
      });
    });
  });

  for (const path of ['/hobbies', '/hobbies/hiking', ACTIVITY]) {
    test(`axe finds no serious problems on ${path}`, async ({ page }) => {
      await open(page, path);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
});

// Platform-specific, so checked locally only: the title leaves out @hobbies, which CI runs. Reduced
// motion shows the finished trail and keeps the scene still.
test.describe('activity screenshots @visual', () => {
  test.use({ reducedMotion: 'reduce' });

  test('an activity page with its trail', async ({ page }) => {
    await open(page, ACTIVITY);
    const trail = page.locator('[data-trail="mam-tor"]');
    await trail.locator('.frame').scrollIntoViewIfNeeded();
    await expect(trail).toHaveAttribute('data-state', 'done');
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await expect(page).toHaveScreenshot('activity.png');
  });
});
