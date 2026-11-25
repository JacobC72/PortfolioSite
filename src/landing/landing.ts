/**
 * The landing page's behaviour. Loaded only by src/pages/index.astro, so nothing here runs on
 * any other route (LU-4).
 */
import { SCENE_FAILED, SCENE_READY } from '../scene/events';
import { attachInput, type Intent } from './input';
import { LookUp, type Frame } from './lookup';
import { initParallax } from './parallax';
import { quadTransform } from '../scene/signpost';
import { getView } from '../scene/view';

const root = document.querySelector<HTMLElement>('[data-landing]');
if (root) {
  initPoster(root);
  initSign(root);
  initLookUp(root);
}

/**
 * LU-1, LU-2, LU-5: the look-up transition. Requests made before the scene is live are kept and
 * run once it is (the poster is a still, so it can't tilt).
 */
function initLookUp(root: HTMLElement): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lookUp = new LookUp(reduced);
  const view = getView();
  const sign = root.querySelector<HTMLElement>('[data-sign]');
  const upButton = root.querySelector<HTMLElement>('[data-look-up]');
  const downButton = root.querySelector<HTMLElement>('[data-look-down]');
  let pending: Intent | null = null;
  let frameId = 0;
  let lastTime = 0;

  const render = (f: Frame) => {
    view.lift = f.lift;
    root.style.setProperty('--lift', f.lift.toFixed(4));
    root.style.setProperty('--curtain', f.curtain.toFixed(3));
    if (root.dataset.view === f.place) return;
    const from = root.dataset.view;
    root.dataset.view = f.place;
    // In the sky the signpost is out of frame: take it out of the tab order, and give focus to
    // the way back. Coming home, focus returns to Look up.
    const inSky = f.place === 'sky';
    sign?.toggleAttribute('inert', f.place !== 'ground');
    if (downButton) downButton.hidden = !inSky;
    if (inSky && sign?.contains(document.activeElement)) downButton?.focus({ preventScroll: true });
    if (f.place === 'ground' && from === 'falling' && document.activeElement === downButton) upButton?.focus({ preventScroll: true });
  };

  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    render(lookUp.step(dt));
    frameId = lookUp.moving ? requestAnimationFrame(tick) : 0;
  };

  const go = (intent: Intent) => {
    if (root.dataset.scene !== 'live') {
      pending = intent;
      return;
    }
    if (intent === 'up') lookUp.up();
    else lookUp.down();
    if (!frameId && lookUp.moving) {
      lastTime = performance.now();
      frameId = requestAnimationFrame(tick);
    }
  };

  render(lookUp.frame());
  // LS-5: parallax, except with reduced motion. iOS asks for the tilt on the first touch gesture.
  const tilt = reduced ? null : initParallax(root);
  attachInput(root, go, () => tilt?.requestTilt());
  upButton?.addEventListener('click', () => go('up'));
  downButton?.addEventListener('click', () => go('down'));
  window.addEventListener(
    SCENE_READY,
    () => {
      // Wait for initPoster to mark the scene live, then run anything asked for meanwhile.
      queueMicrotask(() => {
        if (pending) go(pending);
        pending = null;
      });
    },
    { once: true },
  );
}

/** LS-1: the poster shows at first paint; the live canvas fades in over it once ready. */
function initPoster(root: HTMLElement): void {
  const poster = root.querySelector<HTMLElement>('[data-poster]');
  const live = root.querySelector<HTMLElement>('[data-live]');
  const goLive = () => {
    if (root.dataset.scene === 'live') return;
    root.dataset.scene = 'live';
    // The poster stays underneath until the fade ends, then leaves the compositor.
    const done = () => poster?.remove();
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
