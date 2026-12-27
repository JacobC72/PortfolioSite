/**
 * The sky's history (SN-3, SN-4, PG-3), as a pure state
 * machine: events in, the new state and a list of effects out. The stage script
 * (src/landing/stage.ts) carries the effects out (history calls, panels, the glide, the tilt).
 *
 * - Opening a star from the sky pushes its URL; opening another while one is open replaces it,
 *   so one Back always returns to the sky.
 * - Closing goes back if we pushed the entry (the one before is the sky), otherwise (a direct
 *   visit) replaces it with `/sky`.
 * - Looking up or down replaces `/night` with `/sky` or back, so Back never tilts the view.
 * - Looking down with a panel open closes it and goes on down to the ground.
 * - Opening a page from the ground (the corner menu) pushes it and looks up on the way. A page
 *   with no star (About) opens over the sky at rest.
 * - Back and Forward (popstate) bring the view to whatever the URL says.
 */

export type Place = 'ground' | 'sky';

export interface RouteState {
  /** The URL path now showing. */
  path: string;
  /** The item or section whose panel is open (its URL), if any. */
  open: string | null;
  /** True if this history entry was pushed by opening a panel (so closing can go back). */
  pushed: boolean;
  /** Where the view last came to rest. */
  place: Place;
}

export type RouteEvent =
  /** A star, a name, or a link to one, was opened. */
  | { type: 'open'; href: string }
  /** The panel's close button, or Esc. */
  | { type: 'close' }
  /** A request to look down (wheel, swipe, arrow key or the way-back button). */
  | { type: 'down' }
  /** The look-up or look-down finished. */
  | { type: 'arrive'; place: Place }
  /** Back or Forward: the new path, its panel target if it has one, and whether we pushed it. */
  | { type: 'pop'; path: string; target: string | null; pushed: boolean };

export type Effect =
  | { type: 'push'; url: string }
  | { type: 'replace'; url: string }
  | { type: 'back' }
  /** Open this panel (fetching it if needed) and glide to its star. */
  | { type: 'show'; href: string }
  /** Close the panel and glide back to the open sky. */
  | { type: 'hide' }
  /** Look up, or down. */
  | { type: 'rise' }
  | { type: 'fall' };

export const GROUND = '/night';
export const SKY = '/sky';

/** The state on load: where the page starts, and the panel it was built with (if any). */
export function startRoute(path: string, open: string | null, place: Place): RouteState {
  return { path, open, pushed: false, place };
}

export function route(s: RouteState, e: RouteEvent): { state: RouteState; effects: Effect[] } {
  switch (e.type) {
    case 'open': {
      if (s.open === e.href) return { state: s, effects: [] };
      const history: Effect = s.open ? { type: 'replace', url: e.href } : { type: 'push', url: e.href };
      const effects: Effect[] = [{ type: 'show', href: e.href }, history];
      // From the ground (the corner menu, SW-1): look up on the way.
      if (s.place === 'ground') effects.push({ type: 'rise' });
      return { state: { ...s, path: e.href, open: e.href, pushed: s.open ? s.pushed : true }, effects };
    }
    case 'close': {
      if (!s.open) return { state: s, effects: [] };
      return {
        state: { ...s, path: SKY, open: null, pushed: false },
        effects: [{ type: 'hide' }, s.pushed ? { type: 'back' } : { type: 'replace', url: SKY }],
      };
    }
    case 'down': {
      if (!s.open) return { state: s, effects: [{ type: 'fall' }] };
      return {
        state: { ...s, path: GROUND, open: null, pushed: false },
        effects: [{ type: 'hide' }, { type: 'replace', url: GROUND }, { type: 'fall' }],
      };
    }
    case 'arrive': {
      const state = { ...s, place: e.place };
      if (e.place === 'sky' && s.path === GROUND) return { state: { ...state, path: SKY }, effects: [{ type: 'replace', url: SKY }] };
      if (e.place === 'ground' && s.path !== GROUND) {
        const effects: Effect[] = s.open ? [{ type: 'hide' }] : [];
        effects.push({ type: 'replace', url: GROUND });
        return { state: { ...state, path: GROUND, open: null, pushed: false }, effects };
      }
      return { state, effects: [] };
    }
    case 'pop': {
      const state = { ...s, path: e.path, pushed: e.pushed, open: e.target };
      const effects: Effect[] = [];
      if (e.target) {
        if (e.target !== s.open) effects.push({ type: 'show', href: e.target });
        if (s.place === 'ground') effects.push({ type: 'rise' });
      } else {
        if (s.open) effects.push({ type: 'hide' });
        if (e.path === GROUND && s.place === 'sky') effects.push({ type: 'fall' });
        if (e.path !== GROUND && s.place === 'ground') effects.push({ type: 'rise' });
      }
      return { state, effects };
    }
  }
}

/** A URL path without its trailing slash (except the root), so `/research/x/` matches `/research/x`. */
export function cleanPath(path: string): string {
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}
