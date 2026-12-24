// Cloudflare Worker in front of the static site (dist/).
// Redirects http to https and www to the apex; serves the cached Kp proxy at /api/kp (SKY-4);
// everything else is served from the static assets.
import { KP_PATH, handleKp } from './kp';
import { canonicalRedirect } from './redirect';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

interface Context {
  waitUntil(promise: Promise<unknown>): void;
}

/** Cloudflare's default edge cache, when running on Workers. */
function edgeCache() {
  const c = (globalThis as { caches?: { default?: Cache } }).caches;
  return c?.default;
}

export default {
  async fetch(request: Request, env: Env, ctx?: Context): Promise<Response> {
    const url = new URL(request.url);
    const target = canonicalRedirect(url);
    if (target) return Response.redirect(target, 301);
    if (url.pathname === KP_PATH) {
      return handleKp(request, {
        fetch: (input, init) => fetch(input, init),
        cache: edgeCache(),
        waitUntil: ctx ? (p) => ctx.waitUntil(p) : undefined,
      });
    }
    return env.ASSETS.fetch(request);
  },
};
