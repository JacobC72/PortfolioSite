// Measures the scene's frame rate with the ?perf=1 readout (phase 1, done-when #2).
// Opens /lookdev in installed Chrome if available (real GPU, WebGPU), else Playwright's Chromium,
// waits for the probe to settle, then samples the readout for 10 seconds.
// Usage: node scripts/measure-fps.mjs [baseUrl|serve] [--headed] [--query=extra&params] [--path=/] [--up] [--glide] [--trail]
//   serve (the default) runs astro preview on the current build for this run only;
//   --path=/ measures the landing; --up looks up to the sky first (phase 2);
//   --glide (with --path=/sky) opens and closes a star six times and times every frame while the
//   camera glides (phase 3). The readout's moving average is too slow for a 1.4 s glide;
//   --trail opens two activities in place over the live scene and times every frame while each trail
//   draws and is then dragged for 4 s (phase 6, BW-3).
import { chromium } from '@playwright/test';
import { withPreview } from './serve.mjs';

const target = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'serve';
const headed = process.argv.includes('--headed');
const extra = process.argv.find((a) => a.startsWith('--query='))?.slice(8) ?? '';
const trail = process.argv.includes('--trail');
const path = process.argv.find((a) => a.startsWith('--path='))?.slice(7) ?? (trail ? '/hobbies/hiking' : '/lookdev');
const up = process.argv.includes('--up');
const glide = process.argv.includes('--glide');
// Extra CSS injected after load, to find what a frame costs (e.g. --style="[data-panel]{backdrop-filter:none}").
const style = process.argv.find((a) => a.startsWith('--style='))?.slice(8);
const args = process.platform === 'win32' ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'] : [];

async function launch() {
  try {
    return { browser: await chromium.launch({ channel: 'chrome', headless: !headed, args }), name: 'Chrome' };
  } catch {
    return { browser: await chromium.launch({ headless: !headed, args }), name: 'Playwright Chromium' };
  }
}

await (target === 'serve' ? withPreview(measure) : measure(target));

async function measure(base) {
const { browser, name } = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${base}${path}?perf=1${extra ? `&${extra}` : ''}`);
  const gpu = await page.evaluate(async () => {
    const adapter = await navigator.gpu?.requestAdapter();
    return adapter ? `${adapter.info.vendor} ${adapter.info.architecture} ${adapter.info.description}`.trim() : 'no WebGPU adapter';
  });
  console.log(`GPU: ${gpu}`);
  if (trail) await page.keyboard.press('Shift'); // a content page starts its scene on the first input
  await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 90000 });
  if (style) await page.addStyleTag({ content: style });
  await page.waitForTimeout(6000); // let the probe finish and any tier change rebuild
  if (up) {
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(3000);
  }
  if (trail) {
    await measureTrail(page, name);
    return;
  }
  if (glide) {
    await measureGlide(page, name);
    return;
  }
  const readings = [];
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(500);
    readings.push(await page.getByTestId('perf').textContent());
  }
  const fps = readings.map((r) => Number(/^(\d+)/.exec(r ?? '')?.[1] ?? 0)).sort((a, b) => a - b);
  console.log(`${name}, 1440×900, ${path}${up ? ' (sky)' : ''}, ${readings.at(-1)}`);
  console.log(`fps over 10 s: min ${fps[0]}, median ${fps[fps.length >> 1]}, max ${fps.at(-1)}`);
} finally {
  await browser.close();
}
}

/** Times every frame while a trail draws itself, then while the mouse drags it to and fro. */
async function measureTrail(page, name) {
  await page.evaluate(() => {
    window.__trail = { phase: '', drawing: [], dragging: [] };
    let last = 0;
    const loop = (t) => {
      const state = document.querySelector('[data-trail]')?.dataset.state;
      const phase = window.__trail.phase || (state === 'drawing' ? 'drawing' : '');
      if (last && phase) window.__trail[phase].push(t - last);
      last = phase ? t : 0;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  console.log(`${name}, 1440×900, trails over the live scene, ${await page.getByTestId('perf').textContent()}`);
  for (const slug of ['moel-siabod-snowdon', 'mam-tor']) {
    await page.evaluate(() => Object.assign(window.__trail, { drawing: [], dragging: [] }));
    await page.locator(`a.card[href="/hobbies/hiking/${slug}"]`).click();
    const figure = page.locator(`[data-trail="${slug}"]`);
    await figure.locator('.frame').scrollIntoViewIfNeeded();
    await page.locator(`[data-trail="${slug}"][data-state="done"]`).waitFor({ timeout: 30000 });
    const canvas = figure.locator('canvas');
    const drawn = () => canvas.evaluate((c) => Number(c.dataset.frames));
    const box = await canvas.boundingBox();
    const y = box.y + box.height / 2;
    const at = (turn) => box.x + box.width * (0.5 + 0.35 * Math.sin(turn));
    await page.mouse.move(at(0), y);
    await page.mouse.down();
    const before = await drawn();
    await page.evaluate(() => (window.__trail.phase = 'dragging'));
    const start = Date.now();
    while (Date.now() - start < 4000) await page.mouse.move(at((Date.now() - start) / 400), y);
    await page.evaluate(() => (window.__trail.phase = ''));
    const turned = (await drawn()) - before;
    await page.mouse.up();
    const log = await page.evaluate(() => window.__trail);
    for (const phase of ['drawing', 'dragging']) {
      const ms = log[phase].sort((a, b) => a - b);
      const fps = (q) => (1000 / ms[Math.min(ms.length - 1, Math.floor(q * ms.length))]).toFixed(0);
      const slow = ms.filter((m) => m > 1000 / 28).length;
      console.log(`  ${slug}, ${phase}: median ${fps(0.5)} fps, 90% of frames at least ${fps(0.9)}, slowest ${fps(1 - 1e-9)}; ${slow} of ${ms.length} under 28${phase === 'dragging' ? `; the trail drew ${turned} frames` : ''}`);
    }
    await page.locator('[data-panel-back]').click();
    await page.locator('[data-panel="/hobbies/hiking"]').waitFor();
  }
}

/** Times every frame while the fly-to's zoom is between 0 and 1, over six glides in and six out. */
async function measureGlide(page, name) {
  await page.evaluate(() => {
    const log = (window.__glideFrames = []);
    window.__glideSlow = [];
    let last = 0;
    const loop = (t) => {
      const z = window.__view?.focus.zoom ?? 0;
      if (last && z > 0 && z < 1) {
        log.push(t - last);
        if (t - last > 1000 / 28) window.__glideSlow.push({ ms: t - last, text: `${(t - last).toFixed(0)} ms at zoom ${z.toFixed(2)} (glide ${window.__glideIndex})` });
      }
      last = t;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const star = page.locator('[data-star="/research/formality-bias"]');
  for (let i = 0; i < 6; i++) {
    await page.evaluate((n) => (window.__glideIndex = n), i + 1);
    await star.click();
    await page.waitForFunction(() => window.__view?.focus.zoom === 1, null, { timeout: 20000 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__view?.focus.zoom === 0, null, { timeout: 20000 });
    await page.waitForTimeout(300);
  }
  const ms = (await page.evaluate(() => window.__glideFrames)).sort((a, b) => a - b);
  const fps = (q) => (1000 / ms[Math.min(ms.length - 1, Math.floor(q * ms.length))]).toFixed(0);
  const tier = await page.getByTestId('perf').textContent();
  console.log(`${name}, 1440×900, ${path} glides, ${tier}`);
  console.log(`fps over ${ms.length} glide frames: median ${fps(0.5)}, 90% of frames at least ${fps(0.9)}, slowest ${fps(1 - 1e-9)}`);
  const slow = (await page.evaluate(() => window.__glideSlow)).sort((a, b) => b.ms - a.ms);
  const worst = slow.slice(0, 5).map((s) => s.text);
  console.log(`${slow.length} frames under 28 fps${worst.length ? `; the slowest:\n  ${worst.join('\n  ')}` : ''}`);
}
