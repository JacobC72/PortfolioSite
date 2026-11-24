// Cloudflare Worker in front of the static site (dist/).
// Redirects http to https and www to the apex; everything else is served from the
// static assets. Phase 5 adds the cached Kp proxy (SKY-4) here.
import { canonicalRedirect } from './redirect';

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const target = canonicalRedirect(new URL(request.url));
    if (target) return Response.redirect(target, 301);
    return env.ASSETS.fetch(request);
  },
};
