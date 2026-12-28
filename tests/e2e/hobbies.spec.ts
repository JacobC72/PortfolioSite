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

  test('BW-2, PG-4: the plain view has each activity in full under its hobby, folded away', async ({ page }) => {
    await page.goto('/plain/hobbies');
    await expect(page.locator('#hobbies-hiking > details h4.title')).toHaveCount(3);
    await expect(page.locator('#hobbies-running > details h4.title')).toHaveCount(1);
    await expect(page.locator('details')).toHaveCount(2); // none for a hobby without activities
    const distance = page.locator('#activity-mam-tor .metrics dd').first();
    await expect(distance).toBeHidden();
    await page.getByText('See hikes', { exact: true }).click();
    await expect(distance).toBeVisible();
    await expect(distance).toHaveText('12.2 km');
    await page.getByText('See hikes', { exact: true }).click();
    await expect(distance).toBeHidden();
  });

  test.describe('the flat map', () => {
    const PATH = '/hobbies/hiking/moel-siabod-snowdon';
    const map = (page: Page) => page.locator('[data-trail]');

    test('BW-3: the route waits until it is seen, then draws itself once', async ({ page }) => {
      await page.setViewportSize({ width: page.viewportSize()?.width ?? 1280, height: 420 }); // starts below the fold
      await page.goto(PATH);
      await expect(map(page)).toHaveAttribute('data-state', 'waiting');
      await expect(map(page).locator('.line path').first()).toBeHidden();
      await map(page).locator('.frame').scrollIntoViewIfNeeded();
      await expect(map(page)).toHaveAttribute('data-state', /drawing|done/);
      await expect(map(page)).toHaveAttribute('data-state', 'done');
      await expect(map(page).locator('.line path').first()).toBeVisible();
      await expect(map(page).locator('canvas, button')).toHaveCount(0);
      await expect(map(page).locator('img')).toHaveAttribute('alt', /34\.4 km/);
      await expect(map(page)).toContainText('Contains OS data');
    });

    test('BW-3: reduced motion shows the finished route at once', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(PATH);
      await expect(map(page)).toHaveAttribute('data-state', 'done');
    });

    test('BW-2: also runs in a panel opened in place, each time it is opened', async ({ page, isMobile }) => {
      const press = (l: Locator) => pressSettled(page, l, isMobile);
      await open(page, '/hobbies/hiking');
      for (let i = 0; i < 2; i++) {
        await press(panel(page, '/hobbies/hiking').locator(`a.card[href="${ACTIVITY}"]`));
        await settled(page, map(page));
        await map(page).locator('.frame').scrollIntoViewIfNeeded();
        await expect(map(page)).toHaveAttribute('data-state', 'done');
        await press(panel(page, ACTIVITY).locator('[data-panel-back]'));
        await expect(panel(page, '/hobbies/hiking')).toBeVisible();
      }
    });

    test('PG-4: the plain view has the four maps, no canvas, and the terrain credit', async ({ page }) => {
      await page.goto('/plain/hobbies');
      const maps = page.locator('img[src^="/trails/"]');
      await expect(maps).toHaveCount(4);
      for (const fold of await page.locator('details > summary').all()) await fold.click();
      for (const img of await maps.all()) {
        await img.scrollIntoViewIfNeeded();
        await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(Number(await img.getAttribute('width')));
      }
      await expect(page.locator('canvas, button')).toHaveCount(0);
      await expect(page.locator('footer')).toContainText('Contains OS data © Crown copyright');
      await expect(page.locator('footer')).toContainText('ESA/Gaia/DPAC');
      await expect(page.locator('footer a[rel="license"]')).toHaveText('CC BY-SA 3.0 IGO');
    });

    test.describe('without JavaScript', () => {
      test.use({ javaScriptEnabled: false });
      test('the map and its finished route show', async ({ page }) => {
        await page.goto(ACTIVITY);
        await map(page).locator('img').scrollIntoViewIfNeeded();
        await expect(map(page).locator('img')).toBeVisible();
        await expect(map(page).locator('.line path').first()).toBeVisible();
        await expect(map(page)).toContainText('Contains OS data');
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
