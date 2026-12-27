/**
 * The sky stage's behaviour (src/components/SkyStage.astro): the landing `/`, `/sky`, every item
 * page and every section page. It hijacks the wheel and swipes for looking up, so it is loaded by
 * the stage only, never by any other route (LU-4); the item panels inside it scroll natively.
 * `data-start` on the stage says where the view begins (ground, sky or item).
 */
import { SCENE_FAILED, SCENE_READY } from '../scene/events';
import { attachInput, type Intent } from './input';
import { LookUp, type Frame } from './lookup';
import { initParallax } from './parallax';
import { quadTransform } from '../sky/project';
import { initSky } from '../sky/interact';
import { Glide } from '../sky/glide';
import { cleanPath, GROUND, route, startRoute, type Effect, type RouteEvent } from '../sky/router';
import { getView } from '../scene/view';
import { mountTrail } from '../trails/mount';

const root = document.querySelector<HTMLElement>('[data-landing]');
if (root) {
  initPoster(root);
  initSign(root);
  initStage(root);
}

interface LoadedPanel {
  panel: HTMLElement;
  title: string;
}

/**
 * LU-1, LU-2, LU-5: the look-up transition; SN-3, SN-4, PG-3: opening stars (the glide, the
 * panel, the history). Look-up requests made before the scene is live are kept and run once it
 * is (the poster is a still, so it can't tilt).
 */
function initStage(root: HTMLElement): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = root.dataset.start;
  const lookUp = new LookUp(reduced, start === 'ground' ? 0 : 1);
  const view = getView();
  const sign = root.querySelector<HTMLElement>('[data-sign]');
  const upButton = root.querySelector<HTMLElement>('[data-look-up]');
  const prompt = root.querySelector<HTMLElement>('[data-prompt]');
  const downButton = root.querySelector<HTMLElement>('[data-look-down]');
  const nav = root.querySelector<HTMLElement>('[data-sky-nav]');
  const sky = initSky(root, (href) => dispatch({ type: 'open', href }));
  const uvOf = (href: string) => sky?.uvOf(href) ?? null;
  // Pages that open as a panel over the sky: every star and section, plus pages with no star
  // (About, featured activities), listed on the stage.
  const starless = new Set((root.dataset.panels ?? '').split(' ').filter(Boolean));
  const isPage = (href: string) => uvOf(href) !== null || starless.has(href);
  /** The page whose star stands for this one: itself, or for an activity its hobby (the page above
   * it); null for About. */
  const starFor = (href: string): string | null => {
    if (uvOf(href)) return href;
    const above = href.slice(0, href.lastIndexOf('/'));
    return uvOf(above) ? above : null;
  };
  const focusOf = (href: string) => {
    const star = starFor(href);
    return star === null ? null : uvOf(star);
  };
  const menu = initMenu(root);

  // A direct visit to an item or section starts flown in to its star, with its panel open.
  const firstPanel = root.querySelector<HTMLElement>('[data-panel]');
  const firstOpen = firstPanel?.dataset.panel ?? null;
  const firstUv = firstOpen ? focusOf(firstOpen) : null;
  const glide = new Glide(reduced, firstUv ? { u: firstUv[0], v: firstUv[1], zoom: 1 } : undefined);
  view.focus = glide.focus;
  let state = startRoute(cleanPath(location.pathname), firstOpen, start === 'ground' ? 'ground' : 'sky');

  /** Panels by URL: the one built into the page, and each one fetched since. */
  const panels = new Map<string, Promise<LoadedPanel | null>>();
  if (firstPanel && firstOpen) panels.set(firstOpen, Promise.resolve({ panel: firstPanel.cloneNode(true) as HTMLElement, title: document.title }));
  /** Stops the trail view of the panel on show (BW-2), if it has one. */
  let stopTrail = firstPanel ? mountTrail(firstPanel, reduced) : () => undefined;
  /** Bumped on every show and hide, so a slow fetch can't put back a panel already left. */
  let showing = 0;

  /** Set when leaving the sky took focus out of the way back or the star list. */
  let focusHome = false;
  let pending: Intent | null = null;
  let frameId = 0;
  let lastTime = 0;
  /** The place last applied; null until the first render (the HTML's data-view is only a guess). */
  let shown: string | null = null;

  const render = (f: Frame) => {
    view.lift = f.lift;
    view.focus = glide.focus;
    root.style.setProperty('--lift', f.lift.toFixed(4));
    root.style.setProperty('--curtain', Math.max(f.curtain, glide.curtain).toFixed(3));
    if (shown === f.place) return;
    const from = shown;
    shown = root.dataset.view = f.place;
    // In the sky the signpost is out of frame: take it out of the tab order, and give focus to
    // the way back. Coming home, focus returns to Look up.
    // The star list (SN-5) is likewise only reachable in the sky.
    const inSky = f.place === 'sky';
    if (!inSky && (document.activeElement === downButton || nav?.contains(document.activeElement))) focusHome = true;
    const wasOnPrompt = prompt !== null && document.activeElement === prompt;
    sign?.toggleAttribute('inert', f.place !== 'ground');
    prompt?.toggleAttribute('inert', inSky);
    nav?.toggleAttribute('inert', !inSky);
    if (downButton) downButton.hidden = !inSky;
    sky?.place(f.place);
    if (inSky) focusHome = false;
    if (inSky && (wasOnPrompt || sign?.contains(document.activeElement))) downButton?.focus({ preventScroll: true });
    if (f.place === 'ground' && from === 'falling' && focusHome) {
      focusHome = false;
      upButton?.focus({ preventScroll: true });
    }
    if (f.place === 'sky' || f.place === 'ground') dispatch({ type: 'arrive', place: f.place });
  };

  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    const f = lookUp.step(dt);
    glide.step(dt);
    render(f);
    frameId = lookUp.moving || glide.moving ? requestAnimationFrame(tick) : 0;
  };

  const kick = () => {
    if (frameId || !(lookUp.moving || glide.moving)) return;
    lastTime = performance.now();
    frameId = requestAnimationFrame(tick);
  };

  /** Tilts the view (the router has already had its say). */
  const tilt = (intent: Intent) => {
    if (root.dataset.scene !== 'live') {
      pending = intent;
      return;
    }
    if (intent === 'up') lookUp.up();
    else lookUp.down();
    kick();
  };

  /** A request from the visitor: looking down goes through the router (it closes any panel). */
  const request = (intent: Intent) => {
    if (intent === 'down') dispatch({ type: 'down' });
    else tilt('up');
  };

  function dispatch(e: RouteEvent): void {
    const before = state;
    const r = route(state, e);
    state = r.state;
    for (const effect of r.effects) apply(effect, before.open);
  }

  function apply(effect: Effect, wasOpen: string | null): void {
    // The query string stays (deterministic mode's ?t=&seed=&kp=, or a campaign tag).
    const withQuery = (url: string) => url + location.search;
    switch (effect.type) {
      case 'push':
        history.pushState({ sky: true }, '', withQuery(effect.url));
        break;
      case 'replace':
        // A swapped panel keeps the entry's mark, so closing it still goes back.
        history.replaceState(state.pushed ? { sky: true } : null, '', withQuery(effect.url));
        if (!state.open) document.title = (effect.url === GROUND ? root.dataset.titleGround : root.dataset.titleSky) ?? document.title;
        break;
      case 'back':
        history.back();
        break;
      case 'show':
        showPanel(effect.href);
        break;
      case 'hide':
        hidePanel(wasOpen);
        break;
      case 'rise':
        tilt('up');
        break;
      case 'fall':
        tilt('down');
        break;
    }
  }

  function loadPanel(href: string): Promise<LoadedPanel | null> {
    let p = panels.get(href);
    if (!p) {
      p = fetch(href)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then((html) => {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const panel = doc.querySelector<HTMLElement>('[data-panel]');
          return panel ? { panel, title: doc.title } : null;
        })
        .catch(() => null);
      panels.set(href, p);
    }
    return p;
  }

  /** SN-3: glide to the star, and swap its panel in (fetched from its page); focus moves into it. */
  function showPanel(href: string): void {
    sky?.hideLabel();
    const uv = focusOf(href);
    // A page with no star (About) opens over the whole sky.
    if (uv) glide.to({ u: uv[0], v: uv[1], zoom: 1 });
    else glide.home();
    kick();
    const token = ++showing;
    void loadPanel(href).then((got) => {
      if (token !== showing) return;
      if (!got) {
        // Offline or a failed fetch: the page itself still works.
        panels.delete(href);
        window.location.assign(href);
        return;
      }
      const panel = document.importNode(got.panel, true);
      stopTrail();
      root.querySelector('[data-panel]')?.remove();
      root.append(panel);
      stopTrail = mountTrail(panel, reduced);
      wakeScripts(panel);
      document.title = got.title;
      panel.focus({ preventScroll: true });
    });
  }

  /** SN-4: the panel goes, the camera glides back out, and focus returns to the star's link. */
  function hidePanel(href: string | null): void {
    showing++;
    const panel = root.querySelector<HTMLElement>('[data-panel]');
    const hadFocus = panel?.contains(document.activeElement) ?? false;
    stopTrail();
    panel?.remove();
    glide.home();
    kick();
    const star = href ? starFor(href) : null;
    const link = star ? nav?.querySelector<HTMLElement>(`[data-nav="${CSS.escape(star)}"]`) : null;
    if (link && !nav?.inert) link.focus({ preventScroll: true });
    else if (hadFocus) downButton?.focus({ preventScroll: true });
  }

  render(lookUp.frame());
  // LS-5: parallax, except with reduced motion. iOS asks for the tilt on the first touch gesture.
  const parallax = reduced ? null : initParallax(root);
  attachInput(root, request, () => parallax?.requestTilt());
  upButton?.addEventListener('click', () => request('up'));
  prompt?.addEventListener('click', () => request('up'));
  // A click on the open view looks up too, unless it was only to close the menu.
  let closingMenu = false;
  root.addEventListener('pointerdown', () => (closingMenu = root.querySelector('[data-menu] details[open]') !== null));
  root.addEventListener('click', (e) => {
    const onControl = e.target instanceof Element && e.target.closest('a, button, summary, [data-menu], [data-sign] header, [data-panel]') !== null;
    if (state.place === 'ground' && !closingMenu && !onControl) request('up');
  });
  downButton?.addEventListener('click', () => request('down'));

  // Links to stars, sections and starless pages (the hidden list, a section's list, the corner
  // menu, the panel's close) open in place. From the ground they look up on the way, once the
  // scene is live (before that, or without a renderer, they load as plain pages). Modified clicks
  // and other links (the CV, the plain view) behave as links.
  root.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!a || a.origin !== location.origin) return;
    menu?.close();
    if (a.matches('[data-panel-close]')) {
      e.preventDefault();
      dispatch({ type: 'close' });
      return;
    }
    const href = cleanPath(a.pathname);
    if (!isPage(href) || a.hasAttribute('download')) return;
    if (state.place === 'ground' && root.dataset.scene !== 'live') return;
    e.preventDefault();
    dispatch({ type: 'open', href });
  });

  // SN-4: Esc closes the panel (an open menu first).
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (menu?.close(true)) {
      e.preventDefault();
      return;
    }
    if (!state.open) return;
    e.preventDefault();
    dispatch({ type: 'close' });
  });

  // Back and Forward bring the view to whatever the URL says.
  window.addEventListener('popstate', (e) => {
    const path = cleanPath(location.pathname);
    const pushed = (e.state as { sky?: boolean } | null)?.sky === true;
    dispatch({ type: 'pop', path, target: isPage(path) ? path : null, pushed });
  });

  window.addEventListener(
    SCENE_READY,
    () => {
      // Wait for initPoster to mark the scene live, then run anything asked for meanwhile.
      queueMicrotask(() => {
        if (pending) tilt(pending);
        pending = null;
      });
    },
    { once: true },
  );
}

/**
 * PG-2: a panel fetched from another page may hold an explainer island, with the inline script
 * that defines its hydration (Astro's client:visible). Scripts parsed by DOMParser never run, so the
 * island would wait forever: run each inline script again as a fresh element.
 */
function wakeScripts(panel: HTMLElement): void {
  for (const old of panel.querySelectorAll('script:not([src])')) {
    const fresh = document.createElement('script');
    for (const { name, value } of old.attributes) fresh.setAttribute(name, value);
    fresh.textContent = old.textContent;
    old.replaceWith(fresh);
  }
}

/**
 * SW-1: the corner menu is a <details>, so it opens without JavaScript. With it, a click outside
 * closes it, as does Esc (focus goes back to its button) and following a link inside.
 */
function initMenu(root: HTMLElement): { close: (refocus?: boolean) => boolean } | null {
  const details = root.querySelector<HTMLDetailsElement>('[data-menu] details');
  if (!details) return null;
  const close = (refocus = false) => {
    if (!details.open) return false;
    details.open = false;
    if (refocus) details.querySelector('summary')?.focus({ preventScroll: true });
    return true;
  };
  document.addEventListener('pointerdown', (e) => {
    if (e.target instanceof Node && !details.contains(e.target)) close();
  });
  return { close };
}

/** LS-1: the poster shows at first paint; the live canvas fades in over it once ready. */
function initPoster(root: HTMLElement): void {
  const poster = root.querySelector<HTMLElement>('[data-poster]');
  const live = root.querySelector<HTMLElement>('[data-live]');
  const goLive = () => {
    if (root.dataset.scene === 'live') return;
    root.dataset.scene = 'live';
    // The poster stays underneath until the fade ends, then leaves the compositor, and with it the
    // signpost's cut-out: the scene's own card is under it, in the same place (the text layer).
    const done = () => {
      poster?.remove();
      root.querySelector('[data-sign-cutout]')?.remove();
    };
    if (live && getComputedStyle(live).transitionDuration !== '0s') live.addEventListener('transitionend', done, { once: true });
    else done();
  };
  if (window.__sceneReady) goLive();
  else window.addEventListener(SCENE_READY, goLive, { once: true });
  window.addEventListener(SCENE_FAILED, () => (root.dataset.scene = 'failed'), { once: true });
}

/**
 * LS-6: keeps the signpost's text on its boards. CSS places the text layer over the card's rest
 * rectangle; each frame the scene reports the card's corners and the layer is mapped onto them
 * (an identity at rest, a perspective map once the view tilts or shifts).
 */
function initSign(root: HTMLElement): void {
  const sign = root.querySelector<HTMLElement>('[data-sign]');
  if (!sign) return;
  let last = '';
  getView().onSign = (quad) => {
    // The layer's own box, before its transform: offsets are relative to the stage, as is the quad.
    const x = sign.offsetLeft;
    const y = sign.offsetTop;
    const local = quad.map((v, i) => v - (i % 2 === 0 ? x : y));
    const m = quadTransform(sign.offsetWidth, sign.offsetHeight, local);
    const css = `matrix3d(${m.map((v) => +v.toFixed(6)).join(',')})`;
    if (css !== last) sign.style.transform = last = css;
  };
}
