/**
 * Playwright: the look-development scene at laptop and phone sizes, against the production
 * build (`astro preview`). CI runs only the @determinism test; the @visual baselines are
 * platform-specific, so they are made and checked locally (`npm run test:e2e`).
 */
import { defineConfig } from '@playwright/test';

const PORT = 4322;
// On Windows, ANGLE's D3D11 path uses the real GPU; elsewhere Chromium's default (SwiftShader in CI).
// SWIFTSHADER=1 forces the software renderer locally, to reproduce CI.
const args = process.env.SWIFTSHADER
  ? ['--use-angle=swiftshader']
  : process.platform === 'win32'
    ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu']
    : [];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  // toHaveScreenshot shoots until two frames match; a full frame can take seconds without a fast GPU.
  expect: { timeout: 60_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002 } },
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{projectName}/{arg}{ext}',
  use: { baseURL: `http://localhost:${PORT}`, launchOptions: { args } },
  projects: [
    { name: 'laptop', use: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: `npm run build && npx astro preview --port ${PORT}`,
    port: PORT,
    // Never reuse: a leftover preview server would serve a stale dist/ and the build step would be skipped.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
