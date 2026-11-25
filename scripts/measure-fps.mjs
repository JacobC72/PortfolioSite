// Measures the scene's frame rate with the ?perf=1 readout (phase 1, done-when #2).
// Opens /lookdev in installed Chrome if available (real GPU, WebGPU), else Playwright's Chromium,
// waits for the probe to settle, then samples the readout for 10 seconds.
// Usage: node scripts/measure-fps.mjs [baseUrl|serve] [--headed] [--query=extra&params] [--path=/] [--up]
//   serve (the default) runs astro preview on the current build for this run only;
//   --path=/ measures the landing; --up looks up to the sky first (phase 2).
import { chromium } from '@playwright/test';
import { withPreview } from './serve.mjs';

const target = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'serve';
const headed = process.argv.includes('--headed');
const extra = process.argv.find((a) => a.startsWith('--query='))?.slice(8) ?? '';
const path = process.argv.find((a) => a.startsWith('--path='))?.slice(7) ?? '/lookdev';
const up = process.argv.includes('--up');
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
  await page.waitForFunction(() => window.__sceneReady === true, null, { timeout: 90000 });
  await page.waitForTimeout(6000); // let the probe finish and any tier change rebuild
  if (up) {
    await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(3000);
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
