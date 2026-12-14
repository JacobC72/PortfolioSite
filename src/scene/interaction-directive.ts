/**
 * `client:interaction`, a custom Astro client directive (registered in astro.config.mjs): the
 * island's code (and React with it) loads only on the visitor's first input: a click or tap, a
 * key, the wheel or a touch.
 *
 * Content pages use it for the scene: they
 * open on the sky's still, which is the scene at rest, so nothing changes on screen, and the page
 * is free while it's read. Starting the scene at load blocked a simulated phone for 1.5–3 s.
 */
import type { ClientDirective } from 'astro';

// Not pointermove: Chrome fakes a mouse move when a page loads under a resting cursor, which
// would start the scene on every desktop load with no input at all.
const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

const interaction: ClientDirective = (load) => {
  const start = () => {
    for (const type of EVENTS) window.removeEventListener(type, start, true);
    void load().then((hydrate) => hydrate());
  };
  for (const type of EVENTS) window.addEventListener(type, start, { capture: true, passive: true });
};

export default interaction;
