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
  // One canonical URL per page, without a trailing slash (/research/formality-bias): pages build
  // to name.html, Cloudflare drops a trailing slash (wrangler.jsonc html_handling), and the
  // sitemap, canonical tags and the sky's history all use the bare form.
  trailingSlash: 'never',
  build: { format: 'file' },
  // The toolbar sits over the scene and gets into dev screenshots.
  devToolbar: { enabled: false },
  integrations: [
    mdx(),
    react(),
    sitemap({
      filter: (page) => !page.includes('/lookdev'),
      // The invoice demo is static files in public/, which the integration doesn't see.
      customPages: ['https://jacobcrossley.co.uk/projects/invoice-codes'],
    }),
    {
      // `client:interaction`: content pages start the scene on the first input (src/scene/interaction-directive.ts).
      name: 'client-interaction',
      hooks: {
        'astro:config:setup': ({ addClientDirective }) =>
          addClientDirective({ name: 'interaction', entrypoint: './src/scene/interaction-directive.ts' }),
      },
    },
  ],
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
