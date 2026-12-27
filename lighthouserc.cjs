// Lighthouse CI (`npm run lighthouse`): the plain view and two
// content pages, mobile emulation (Lighthouse's default), the median of three runs, 95+ in all
// four categories. Locally it uses the preview already on 4322 (`npx astro preview --port 4322`,
// on a fresh build); on CI it starts one. Chromium is Playwright's, so nothing else to install.
// Content pages start the scene only on the first input (client:interaction), which Lighthouse
// never gives, so they are measured as they first load: the page over the sky's still.
/* eslint-disable @typescript-eslint/no-require-imports -- Lighthouse CI loads its config with require() */
const { readFileSync } = require('node:fs');
const { chromium } = require('@playwright/test');

const heroTime = /heroTime: '([^']+)'/.exec(readFileSync('src/scene/look.ts', 'utf8'))?.[1] ?? '';
const base = process.env.LHCI_BASE ?? 'http://localhost:4322';
// Deterministic mode, as for every screenshot and visual check.
const query = `?t=${heroTime}&seed=1&kp=5`;

module.exports = {
  ci: {
    collect: {
      url: ['/', '/plain', '/research/multimodal-rag', '/projects'].map((p) => base + p + query),
      // Five, not three: a busy machine adds stray long tasks with no work in them (the OS not
      // scheduling the browser), and the median of five rides them out.
      numberOfRuns: 5,
      chromePath: chromium.executablePath(),
      ...(process.env.CI && {
        startServerCommand: 'npx astro preview --port 4322',
        startServerReadyPattern: 'localhost:4322',
      }),
      settings: {
        // Locally, the real GPU (as for screenshots): every phone has one, and without it the
        // scene is drawn in software, one long task per frame. CI's runner has none.
        chromeFlags: process.env.CI
          ? '--headless=new --no-sandbox'
          : '--headless=new --use-angle=d3d11 --enable-unsafe-webgpu --ignore-gpu-blocklist',
        // Lighthouse's 4× CPU slowdown assumes a fast desktop (benchmark index ~1500+). On a
        // slower machine set LHCI_CPU to scale it (Lighthouse's own advice), e.g. 1.5 at ~500.
        ...(process.env.LHCI_CPU && { throttling: { cpuSlowdownMultiplier: Number(process.env.LHCI_CPU) } }),
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.95, aggregationMethod: 'median-run' }],
        'categories:accessibility': ['error', { minScore: 0.95, aggregationMethod: 'median-run' }],
        'categories:best-practices': ['error', { minScore: 0.95, aggregationMethod: 'median-run' }],
        'categories:seo': ['error', { minScore: 0.95, aggregationMethod: 'median-run' }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci' },
  },
};
