// @ts-check
import { createReadStream, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

/**
 * Dev server only: serves docs/reference/ at /__reference/ for the tuning panel's
 * reference overlay. The images are third-party and gitignored, so they never reach a build.
 * @returns {import('vite').Plugin}
 */
function referenceImages() {
  return {
    name: 'reference-images',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__reference', (req, res, next) => {
        const file = join('docs/reference', basename(decodeURIComponent(req.url ?? '')));
        if (!existsSync(file)) return next();
        res.setHeader('Content-Type', file.endsWith('.png') ? 'image/png' : 'image/jpeg');
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  site: 'https://jacobcrossley.co.uk',
  // The toolbar sits over the scene and gets into dev screenshots.
  devToolbar: { enabled: false },
  integrations: [mdx(), react(), sitemap({ filter: (page) => !page.includes('/lookdev') })],
  vite: {
    plugins: [referenceImages()],
    resolve: {
      // React Three Fiber imports bare 'three', which would bundle the classic WebGLRenderer
      // and its shader library (~100 KB gz) next to WebGPURenderer. The scene only uses
      // WebGPURenderer (with its own WebGL 2 backend), so point 'three' at the WebGPU build.
      alias: [{ find: /^three$/, replacement: 'three/webgpu' }],
    },
  },
});
