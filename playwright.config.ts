/**
 * Playwright: the scene and its pages at laptop and phone sizes, against the production build
 * (`astro preview`). CI runs @determinism, @landing, @sky and @pages once per phase; the @visual
 * baselines are platform-specific, so they are made and checked locally (`npm run test:e2e`).
 */
import { defineConfig } from '@playwright/test';

const PORT = 4322;
// CI draws the scene in software at a few frames a second: give every test three times as long,
// and one retry, so a slow run is reported as flaky rather than failing. A real break fails twice.
const CI = !!process.env.CI;
const SLOW = CI || process.env.SWIFTSHADER ? 3 : 1;
// On Windows, ANGLE's D3D11 path uses the real GPU; elsewhere Chromium's default (SwiftShader in CI).
// SWIFTSHADER=1 forces the software renderer locally, to reproduce CI.
const args = process.env.SWIFTSHADER
  ? ['--use-angle=swiftshader']
  : process.platform === 'win32'
    ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu']
    : [];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000 * SLOW,
  retries: CI ? 1 : 0,
  // toHaveScreenshot shoots until two frames match; a full frame can take seconds without a fast GPU.
  // threshold: per-pixel colour tolerance. Playwright's default (0.2) let the Milky Way's shift
  // from grey to purple pass as unchanged; 0.05 still absorbs GPU rounding.
  expect: { timeout: 60_000 * SLOW, toHaveScreenshot: { maxDiffPixelRatio: 0.002, threshold: 0.05 } },
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{projectName}/{arg}{ext}',
  use: { baseURL: `http://localhost:${PORT}`, launchOptions: { args } },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `npm run build && npx astro preview --port ${PORT}`,
    port: PORT,
    // Locally, reuse a preview already running on PORT, so a run doesn't rebuild every time. It
    // serves dist/ from disk: run `npm run build` after a code change, then the tests. CI always
    // builds fresh.
    reuseExistingServer: !CI,
    timeout: 180_000,
  },
});
