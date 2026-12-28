/**
 * Pages and the plain view (PG, SW-1), phase 4, in deterministic mode (SKY-7), at laptop and phone
 * sizes. Stage 1: canonical URLs without a trailing slash, the corner menu and its plain view link,
 * /plain with no 3D and no client JavaScript, and /about as a panel with no star.
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'yaml';

const heroTime = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'))?.[1] ?? '';
const QUERY = `t=${heroTime}&seed=1&kp=5&quality=low`;
const site = parse(readFileSync('src/content/site.yaml', 'utf8')) as {
  name: string;
  menu: { label: string; about: string; plainView: string };
  marker: { downloadCv: string };
  explainers: { compression: { untested: string } };
  links: { email: string };
};
/** The explainer isn't on the dissertation's page at the moment; its tests run again once it is. */
const hasExplainer = readFileSync('src/content/research/multimodal-rag.mdx', 'utf8').includes('<Explainer ');
const SECTIONS = ['/research', '/projects', '/hobbies', '/path', '/learning'];

/** Opens a sky route and waits until the live scene has replaced the poster. */
async function open(page: Page, path: string): Promise<void> {
  const viewport = page.viewportSize();
  if (viewport) await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await page.goto(`${path}?${QUERY}`);
  // Content pages start the scene on the first input (client:interaction): a key that does nothing.
  await page.keyboard.press('Shift');
  await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
}

const menu = (page: Page) => page.locator('[data-menu]');
const summary = (page: Page) => menu(page).locator('summary');
const pathOf = (page: Page) => new URL(page.url()).pathname;

test.describe('pages @pages', () => {
  test('URLs: one canonical form, without a trailing slash', async ({ request }) => {
    for (const path of ['/research/formality-bias', '/research', '/sky', '/about', '/plain']) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(await res.text(), path).toContain(`<link rel="canonical" href="https://jacobcrossley.co.uk${path}">`);
    }
    const sitemap = await (await request.get('/sitemap-0.xml')).text();
    const locs = [...sitemap.matchAll(/<loc>https:\/\/jacobcrossley\.co\.uk([^<]*)<\/loc>/g)].map((m) => m[1] ?? '');
    expect(locs).toContain('/plain');
    expect(locs).toContain('/about');
    expect(locs.filter((l) => l !== '/' && l.endsWith('/'))).toEqual([]);
    expect(locs.some((l) => l.includes('lookdev') || l.endsWith('.html'))).toBe(false);
  });

  test('PG-4, SW-1: the plain view link and the menu show on every sky route', async ({ page, request }) => {
    for (const path of ['/night', '/sky', '/research/formality-bias', '/research', '/about']) {
      const html = await (await request.get(path)).text();
      expect(html, path).toContain('href="/plain"');
    }
    await open(page, '/night');
    await expect(page.getByRole('link', { name: site.menu.plainView })).toBeVisible();
    await expect(summary(page)).toBeVisible();
    await open(page, '/research/formality-bias');
    await expect(page.getByRole('link', { name: site.menu.plainView })).toBeVisible();
    // The laptop panel starts below the menu; the phone's key sits below it.
    const m = await menu(page).boundingBox();
    const p = await page.locator('[data-panel]').boundingBox();
    const k = await page.locator('[data-key]').boundingBox();
    if (m && p && p.x < m.x + m.width) expect(p.y).toBeGreaterThanOrEqual(m.y + m.height);
    if (m && k && k.x + k.width > m.x) expect(k.y).toBeGreaterThanOrEqual(m.y + m.height);
  });

  test('SW-1: the menu lists every section, About, the CV; Esc and a click outside close it', async ({ page, isMobile }) => {
    await open(page, '/sky');
    if (isMobile) await summary(page).tap();
    else await summary(page).click();
    const list = menu(page).locator('ul');
    await expect(list).toBeVisible();
    const hrefs = await list.locator('a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(hrefs).toEqual([...SECTIONS, '/about', '/cv.pdf']);
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(summary(page)).toBeFocused();
    if (isMobile) await summary(page).tap();
    else await summary(page).click();
    await expect(list).toBeVisible();
    const size = page.viewportSize() ?? { width: 1440, height: 900 };
    if (isMobile) await page.touchscreen.tap(20, size.height / 2);
    else await page.mouse.click(20, size.height / 2);
    await expect(list).toBeHidden();
  });

  test('SW-1: by keyboard, the menu opens with Enter and its links take Tab', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Keyboard navigation is checked at the laptop size');
    await open(page, '/sky');
    await summary(page).focus();
    await page.keyboard.press('Enter');
    await expect(menu(page).locator('ul')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu(page).locator('ul a').first()).toBeFocused();
    // Arrow keys in the menu don't tilt the view.
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-view', 'sky');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/research(\?|$)/);
    await expect(page.locator('[data-panel="/research"]')).toBeFocused();
  });

  test('SW-1: a section from the menu on the ground looks up and opens it; Back returns', async ({ page, isMobile }) => {
    await open(page, '/night');
    if (isMobile) await summary(page).tap();
    else await summary(page).click();
    const link = menu(page).locator('a[href="/projects"]');
    if (isMobile) await link.tap();
    else await link.click();
    await expect(page).toHaveURL(/\/projects\?/);
    await expect(page.locator('[data-panel="/projects"]')).toBeVisible();
    // The default expect timeout, not a shorter one: on CI's software renderer, at full laptop
    // size, the tilt and glide take well over 20 s.
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-view', 'sky');
    await expect(menu(page).locator('ul')).toBeHidden();
    await page.goBack();
    await expect(page.locator('[data-panel]')).toHaveCount(0);
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-view', 'ground');
    expect(pathOf(page)).toBe('/night');
  });

  test('PG-6: About opens in place over the whole sky, with email and the CV', async ({ page, isMobile }) => {
    await open(page, '/sky');
    if (isMobile) await summary(page).tap();
    else await summary(page).click();
    const link = menu(page).getByRole('link', { name: site.menu.about });
    if (isMobile) await link.tap();
    else await link.click();
    await expect(page).toHaveURL(/\/about\?/);
    const panel = page.locator('[data-panel="/about"]');
    await expect(panel).toBeFocused();
    // No star: no glide.
    expect(await page.evaluate(() => window.__view?.focus.zoom)).toBe(0);
    await expect(panel.locator(`a[href="mailto:${site.links.email}"]`)).toBeVisible();
    await expect(panel.locator('a[href="/cv.pdf"]')).toHaveAttribute('download', '');
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/sky(\?|$)/);
    await expect(page.locator('[data-panel]')).toHaveCount(0);
  });

  test('PG-6: a direct visit to /about shows its panel', async ({ page }) => {
    await open(page, '/about');
    await expect(page.locator('[data-panel="/about"]')).toBeVisible();
    // One h1, the panel's: off the ground, the signpost's name is not the page's heading.
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('[data-panel="/about"] h1')).toBeVisible();
    expect(await page.evaluate(() => window.__view?.focus.zoom)).toBe(0);
  });

  test('PG-3: a content page loads the scene only on the first input; the landing at once', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (r) => {
      if (r.resourceType() === 'script') scripts.push(new URL(r.url()).pathname);
    });
    await page.goto(`/research/multimodal-rag?${QUERY}`);
    // A moving mouse is not input: Chrome fakes one when a page loads under the cursor.
    await page.mouse.move(10, 10);
    await page.mouse.move(200, 200);
    await page.waitForTimeout(2000);
    // Read on the sky's still: no scene, and with it no three.js. (React may come for an
    // explainer in view, which hydrates on its own.)
    expect(scripts.filter((s) => s.includes('Scene'))).toEqual([]);
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'poster');
    await page.keyboard.press('Shift');
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
    expect(scripts.some((s) => s.includes('Scene'))).toBe(true);

    // The landing doesn't wait: it is the scene.
    scripts.length = 0;
    await page.goto(`/night?${QUERY}`);
    await expect(page.locator('[data-landing]')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
  });

  test('PG-5: the CV is a PDF', async ({ request }) => {
    const res = await request.get('/cv.pdf');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('application/pdf');
  });
});

test.describe('templates @pages', () => {
  /** True if each selector's first match inside `root` comes after the previous one's. */
  const inDocumentOrder = (page: Page, root: string, selectors: string[]) =>
    page.evaluate(
      ([r, sels]) => {
        const scope = document.querySelector(r)!;
        const els = sels.map((s) => scope.querySelector(s));
        if (els.some((e) => !e)) return `missing: ${sels.filter((_, i) => !els[i]).join(', ')}`;
        for (let i = 1; i < els.length; i++) {
          if (!(els[i - 1]!.compareDocumentPosition(els[i]!) & Node.DOCUMENT_POSITION_FOLLOWING)) return `${sels[i]} is before ${sels[i - 1]}`;
        }
        return 'ok';
      },
      [root, selectors] as const,
    );

  test('PG-1: a research page follows the design order, with any explainer after the problem', async ({ page }) => {
    await page.goto(`/research/multimodal-rag?${QUERY}`);
    const panel = '[data-panel="/research/multimodal-rag"]';
    expect(await inDocumentOrder(page, panel, ['h1', '.summary', '.metrics', 'h2', ...(hasExplainer ? ['[data-explainer]'] : []), 'h2 ~ h2', '.tags'])).toBe('ok');
    // MDX curls the apostrophe (’); compare the words.
    const h2s = (await page.locator(`${panel} h2`).allTextContents()).map((t) => t.replaceAll('’', "'"));
    expect(h2s).toEqual(['The problem', 'Approach and key findings', "What I'd do next"]);
  });

  test('PG-2: the explainer loads its code only once it scrolls into view, then works', async ({ page }) => {
    test.skip(!hasExplainer, 'the explainer is not on the page at the moment');
    // A short window, so the explainer starts below the panel's fold at both sizes.
    const size = page.viewportSize() ?? { width: 1440, height: 900 };
    await page.setViewportSize({ width: size.width, height: 520 });
    const loaded: string[] = [];
    page.on('request', (r) => {
      if (/Compression\.[\w-]+\.js/.test(r.url())) loaded.push(r.url());
    });
    await open(page, '/research/multimodal-rag');
    const explainer = page.locator('[data-explainer="compression"]');
    await expect(explainer).not.toBeInViewport();
    expect(loaded).toEqual([]);
    await explainer.scrollIntoViewIfNeeded();
    await expect(explainer.locator('[data-hydrated]')).toBeAttached();
    expect(loaded).toHaveLength(1);
    // The slider moves every method to that size: 2x, then 8x, where averaging holds up and PCA doesn't.
    const kept = explainer.locator('.kept');
    await expect(kept).toHaveText(['99%', '100%', '95%', '90%']);
    await explainer.locator('input[type="range"]').fill('2');
    await expect(explainer.locator('label strong')).toHaveText('8× smaller');
    await expect(kept).toHaveText(['92%', site.explainers.compression.untested, '48%', '35%']);
  });

  test('PG-2: an explainer also hydrates in a panel opened in place', async ({ page, isMobile }) => {
    test.skip(!hasExplainer, 'the explainer is not on the page at the moment');
    await open(page, '/sky');
    const s = page.locator('[data-star="/research/multimodal-rag"]');
    if (isMobile) await s.tap();
    if (isMobile) await s.tap();
    else await s.click();
    const explainer = page.locator('[data-panel="/research/multimodal-rag"] [data-explainer="compression"]');
    await explainer.scrollIntoViewIfNeeded();
    await expect(explainer.locator('[data-hydrated]')).toBeAttached();
  });

  test('PG-3: an item page\'s Back opens its section in place, without a reload; Close stays', async ({ page, isMobile }) => {
    // Once the panel has slid in: with software drawing the slide outlasts the tap's aim.
    const press = async (l: ReturnType<Page['locator']>) => {
      await l.waitFor();
      await page.locator('[data-panel]').evaluate((p) => Promise.all(p.getAnimations().map((a) => a.finished)).then(() => undefined));
      await (isMobile ? l.tap() : l.click());
    };
    await open(page, '/research/multimodal-rag');
    const back = page.locator('[data-panel="/research/multimodal-rag"] [data-panel-back]');
    await expect(back).toHaveAttribute('href', '/research');
    await expect(back).toBeVisible();
    await expect(page.locator('[data-panel="/research/multimodal-rag"] [data-panel-close]')).toBeVisible();
    // A mark on the window: a reload would lose it.
    await page.evaluate(() => ((window as unknown as { __mark: number }).__mark = 1));
    await press(back);
    await expect(page.locator('[data-panel="/research"]')).toBeVisible();
    expect(pathOf(page)).toBe('/research');
    // From the section, into an item and Back again, all in place.
    await press(page.locator('[data-panel="/research"] a.card[href="/research/formality-bias"]'));
    await press(page.locator('[data-panel="/research/formality-bias"] [data-panel-back]'));
    await expect(page.locator('[data-panel="/research"]')).toBeVisible();
    expect(pathOf(page)).toBe('/research');
    expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(1);
    // Section and About panels have no Back.
    await expect(page.locator('[data-panel-back]')).toHaveCount(0);
  });

  test('PG-3: Back and Close stay pinned in a solid bar while the panel scrolls', async ({ page }) => {
    // Short enough that the panel scrolls at both sizes.
    await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 640 });
    await page.goto(`/hobbies/hiking?${QUERY}`);
    // Slid in first: elementFromPoint finds nothing while the panel is still off the screen.
    await page.locator('[data-panel]').evaluate((p) => Promise.all(p.getAnimations().map((a) => a.finished)).then(() => (p.scrollTop = 200)));
    const bar = await page.locator('[data-panel-bar]').evaluate((b) => {
      const panel = b.closest('[data-panel]') as HTMLElement;
      const box = b.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        scrolled: panel.scrollTop,
        background: getComputedStyle(b).backgroundColor,
        fromTop: box.top - panel.getBoundingClientRect().top - panel.clientTop,
        spare: panel.clientWidth - box.width,
        onTop: hit === b,
      };
    });
    expect(bar.scrolled).toBe(200);
    // No alpha: nothing scrolling under it shows through.
    expect(bar.background).toMatch(/^rgb\(/);
    expect(Math.abs(bar.fromTop)).toBeLessThan(1);
    expect(Math.abs(bar.spare)).toBeLessThan(1);
    expect(bar.onTop).toBe(true);
  });

  test('PG-1: section pages show cards; Path is a timeline', async ({ page }) => {
    await page.goto(`/research?${QUERY}`);
    const cards = page.locator('[data-panel="/research"] [data-entries="cards"] .card');
    await expect(cards).toHaveCount(5);
    // The dissertation's card carries its top figure and its tags.
    const rag = page.locator('[data-panel="/research"] a.card[href="/research/multimodal-rag"]');
    await expect(rag.locator('.figure-value')).toHaveText('92%');
    await expect(rag.locator('.card-tags span')).toHaveCount(3);

    await page.goto(`/projects?${QUERY}`);
    // Work in progress is marked.
    await expect(page.locator('[data-panel="/projects"] a.card.forming .forming-mark').first()).toBeVisible();

    await page.goto(`/path?${QUERY}`);
    const stops = page.locator('[data-panel="/path"] [data-entries="timeline"] li');
    expect(await stops.count()).toBeGreaterThanOrEqual(6);
    await expect(stops.first().locator('.stop-when')).toBeVisible();
  });
});

test.describe('opening page and plain view @pages', () => {
  test('the opening page offers the two views, each box a link', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toHaveText("Hi, I'm Jacob");
    // The portrait has loaded, and nothing runs off the side.
    const portrait = page.locator('main img');
    await expect(portrait).toHaveAttribute('alt', /Jacob/);
    expect(await portrait.evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await page.locator('main a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))).toEqual(['/plain', '/night']);
    expect(await page.locator('canvas, script[src], script[type="module"]').count()).toBe(0);
    // The whole box is the button: click a corner, away from the words.
    const box = (await page.locator('main a').first().boundingBox())!;
    await page.mouse.click(box.x + box.width - 6, box.y + box.height - 6);
    await expect(page).toHaveURL(/\/plain$/);
    // Back returns to the choice.
    await page.locator('header a[href="/"]').click();
    expect(pathOf(page)).toBe('/');
  });

  test('PG-4: the tabs have no canvas or scripts, and every star\'s title', async ({ page }) => {
    await open(page, '/sky');
    const titles = await page.locator('[data-sky] [data-star]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title') ?? ''));
    expect(titles.length).toBeGreaterThan(10);
    const scripts: string[] = [];
    page.on('request', (r) => {
      if (r.resourceType() === 'script') scripts.push(r.url());
    });
    await page.goto('/plain');
    // It opens on About; Path comes next.
    const tabs = page.locator('.tabs a');
    const hrefs = await tabs.evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
    expect(hrefs).toEqual(['/plain', '/plain/path', '/plain/research', '/plain/projects', '/plain/hobbies', '/plain/learning']);
    await page.keyboard.press('Tab');
    await expect(page.locator('a[href="#work"]')).toBeFocused();
    await expect(page.locator('a[href="#work"]')).toBeInViewport();
    let text = '';
    for (const href of hrefs) {
      await page.locator(`.tabs a[href="${href}"]`).click();
      await expect(page.locator('.tabs [aria-current="page"]')).toHaveAttribute('href', href);
      expect(pathOf(page)).toBe(href);
      await expect(page.locator('h1')).toHaveText(site.name);
      expect(await page.locator('canvas, script[src], script[type="module"]').count()).toBe(0);
      text += (await page.locator('main').textContent()) ?? '';
      // One h1; headings never skip a level.
      const levels = await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((hs) => hs.map((h) => Number(h.tagName[1])));
      expect(levels.filter((l) => l === 1)).toHaveLength(1);
      for (let i = 1; i < levels.length; i++) expect(levels[i]! - levels[i - 1]!, href).toBeLessThanOrEqual(1);
      // Nothing runs off the side.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), href).toBeLessThanOrEqual(0);
    }
    for (const t of titles) expect(text, t).toContain(t);
    expect(scripts).toEqual([]);
    // Section headings are clearly larger than the item titles.
    const size = (sel: string) => page.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(await size('main > section > h2')).toBeGreaterThan((await size('main h3')) * 1.2);
  });
});

test.describe('the invoice demo @pages', () => {
  // Static files in public/projects/invoice-codes/, served without a trailing slash: every file must load.
  test('opens from its project, replays an invoice, and leads back', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
    page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
    await page.goto('/plain/projects');
    const item = page.locator('#projects-invoice-product-code-resolver');
    await expect(item.locator('a[href="https://github.com/JacobC72/InvoiceDescriptionClassifier"]')).toBeVisible();
    await item.locator('a[href="/projects/invoice-codes"]').click();
    await expect(page).toHaveURL(/\/projects\/invoice-codes$/);
    await page.locator('#run').click();
    await expect(page.locator('#reset')).toBeVisible();
    await expect(page.locator('#status')).toHaveText('5 coded, 2 for you to review, 1 with no match');
    await page.locator('.options button').first().click();
    await expect(page.locator('#status')).toHaveText('5 coded, 1 for you to review, 1 with no match');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.locator('a.back').click();
    await expect(page).toHaveURL(/\/plain\/projects$/);
    expect(problems).toEqual([]);
  });
});

test.describe('accessibility @pages', () => {
  // axe (the engine behind Lighthouse's accessibility audit) on the plain view, About and a
  // research page with the scene live: nothing serious or critical.
  for (const path of ['/', '/plain', '/plain/research', '/plain/projects', '/plain/hobbies', '/projects/invoice-codes', '/about', '/research/multimodal-rag']) {
    test(`axe finds no serious problems on ${path}`, async ({ page }) => {
      if (path === '/' || path.startsWith('/plain') || path === '/projects/invoice-codes') await page.goto(path);
      else await open(page, path);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    });
  }
});

test.describe('without JavaScript @pages', () => {
  test.use({ javaScriptEnabled: false });

  test('PG-4, SW-1: the menu opens and /about, /plain and a section read', async ({ page, isMobile }) => {
    await page.goto('/night');
    if (isMobile) await summary(page).tap();
    else await summary(page).click();
    await expect(menu(page).locator('ul')).toBeVisible();
    await page.goto('/about');
    await expect(page.locator('[data-panel="/about"] h1')).toBeVisible();
    await page.goto('/plain');
    await expect(page.locator('h1')).toHaveText(site.name);
    await page.goto('/research');
    await expect(page.locator('[data-panel="/research"] h1')).toBeVisible();
    await expect(page.locator('[data-panel="/research"] .card').first()).toBeVisible();
  });

  test('every page in the sitemap loads and shows its heading', async ({ page, request }) => {
    const xml = await (await request.get('/sitemap-0.xml')).text();
    const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname);
    expect(paths.length).toBeGreaterThan(20);
    for (const path of paths) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(200);
      // The page's one h1: the signpost's name on /night, the panel's title on a page with a panel.
      await expect(page.locator('h1'), path).toHaveCount(1);
      await expect(page.locator('h1'), path).toBeVisible();
    }
  });

  test('PG-2: without JavaScript an explainer says so, and the plain view has all its numbers', async ({ page }) => {
    test.skip(!hasExplainer, 'the explainer is not on the page at the moment');
    // Playwright's text matching skips <noscript>, so check the note's element is shown.
    const fallback = parse(readFileSync('src/content/site.yaml', 'utf8')).panel.explainer.fallback as string;
    await page.goto('/research/multimodal-rag');
    const note = page.locator('[data-explainer="compression"] .fallback');
    await note.scrollIntoViewIfNeeded();
    await expect(note).toBeVisible();
    expect(await note.evaluate((n) => n.textContent)).toBe(fallback);
    await page.goto('/plain/research');
    const rows = page.locator('[data-explainer="compression"] tbody tr');
    await expect(rows).toHaveCount(4);
    await expect(rows.first().locator('td')).toHaveText(['99%', '96%', '92%', '–']);
  });
});

// Reduced motion keeps parallax still, so each shot is the same frame every run. (The research
// panel's baseline is sky.spec's "an open panel".)
test.describe('pages screenshots @visual', () => {
  test.use({ reducedMotion: 'reduce' });
  const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  test('the plain view', async ({ page }) => {
    await page.goto('/plain');
    await expect(page).toHaveScreenshot('plain.png');
  });

  test('a section page', async ({ page }) => {
    await open(page, '/research');
    await expect(page.locator('[data-panel="/research"] .card').first()).toBeVisible();
    await frames(page);
    await expect(page).toHaveScreenshot('section-research.png');
  });

  test('the menu open', async ({ page, isMobile }) => {
    await open(page, '/sky');
    if (isMobile) await summary(page).tap();
    else await summary(page).click();
    await expect(menu(page).locator('ul')).toBeVisible();
    await frames(page);
    await expect(page).toHaveScreenshot('menu-open.png');
  });
});
