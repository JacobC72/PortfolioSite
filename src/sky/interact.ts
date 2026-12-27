/**
 * The sky layer's behaviour (SkyLayer.astro, SkyNav.astro), run by the stage script:
 *
 * - Follows the camera: each frame the scene reports the sky region's corners (view.onSky) and
 *   every star, line end and name is placed in pixels through that projection (SN-2, SKY-2).
 * - Labels (SN-2): hover a star (mouse) to see its title and summary, click to open its page;
 *   on touch the first tap shows the label and a second tap on the same star opens it. A
 *   constellation name shows its description and brightens its lines; clicking it opens its
 *   section page. Opening goes through `open` (the stage's router and glide, SN-3).
 * - Keyboard (SN-5): focusing a link in the hidden list rings its star (or name) and shows its label.
 */
import { getView } from '../scene/view';
import { mapSky, mapSkyLine } from './project';

export interface SkyControls {
  /** Called by the stage when the view's place changes; labels close when leaving the sky. */
  place(place: string): void;
  /** A star's or name's position in sky-region fractions, or null if the URL isn't in the sky. */
  uvOf(href: string): [number, number] | null;
  /** Closes any label (e.g. when a panel opens). */
  hideLabel(): void;
}

const TARGET = '[data-star], [data-section]';

export function initSky(root: HTMLElement, open: (href: string) => void): SkyControls | null {
  const layer = root.querySelector<HTMLElement>('[data-sky]');
  const tip = layer?.querySelector<HTMLElement>('[data-tip]');
  if (!layer || !tip) return null;
  const tipTitle = tip.querySelector<HTMLElement>('[data-tip-title]');
  const tipSummary = tip.querySelector<HTMLElement>('[data-tip-summary]');
  const tipMeta = tip.querySelector<HTMLElement>('[data-tip-meta]');
  const nav = root.querySelector<HTMLElement>('[data-sky-nav]');

  const uv = (el: Element) => (el.getAttribute('data-uv') ?? '').split(' ').map(Number);
  const points = [...layer.querySelectorAll<HTMLElement>('[data-uv]')]
    .filter((el) => !(el instanceof SVGElement))
    .map((el) => ({ el, uv: uv(el), name: el.dataset.section !== undefined }));
  const lines = [...layer.querySelectorAll<SVGLineElement>('line[data-uv]')].map((el) => ({ el, uv: uv(el) }));
  const targets = new Map<string, HTMLElement>();
  for (const el of layer.querySelectorAll<HTMLElement>(TARGET)) targets.set(hrefOf(el), el);

  /** The star or name whose label is showing, and why. */
  let shown: HTMLElement | null = null;
  /** Touch: the star or name tapped once, waiting for a second tap to open. */
  let armed: HTMLElement | null = null;
  let pointerType = 'mouse';

  // The page's own text over the sky: the key and the corner menu.
  const bars = [...root.querySelectorAll<HTMLElement>('[data-key], [data-menu]')];

  // Follow the camera. Skipped on the ground (the layer is hidden) and when nothing moved.
  let last = '';
  getView().onSky = (map) => {
    if (root.dataset.view === 'ground') return;
    const key = map.map((v) => v.toPrecision(7)).join();
    if (key === last) return;
    last = key;
    // Each point keeps its CSS place (percentages of the layer) and is moved from there by a
    // transform: moving `left` and `top` would count as layout shift (Lighthouse's CLS) when a
    // direct visit starts flown in to a star.
    const width = layer.clientWidth;
    const height = layer.clientHeight;
    // Flown in to a star, a name can end up under the key or the menu: it hides while it would. Never at
    // rest, where the names are laid out clear of both.
    const covered = getView().focus.zoom > 0 ? bars.map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0) : [];
    for (const { el, uv: [u = 0, v = 0], name } of points) {
      // Behind the camera: well off the screen.
      let [x, y] = mapSky(map, u, v) ?? [-9999, -9999];
      // Names land on whole pixels, so their text stays crisp (and renders the same every time);
      // stars keep fractions so the lines still meet them.
      if (name) {
        // A name on the screen is kept whole on it: a long one near the edge would run off. One
        // whose constellation is off screen (zoomed to a star) stays off.
        const half = el.offsetWidth / 2;
        if (x >= 0 && x <= width) x = Math.min(Math.max(x, half + 4), width - half - 4);
        [x, y] = [Math.round(x), Math.round(y)];
        const tall = el.offsetHeight / 2;
        el.classList.toggle(
          'covered',
          covered.some((r) => x + half > r.left && x - half < r.right && y + tall > r.top && y - tall < r.bottom),
        );
      }
      // Through `translate`, after the CSS centring: a hovered star's `scale` would multiply an
      // offset set in `transform`, and zoomed in (a panel open) the offsets are large, so the
      // star jumped from under the cursor and back, flickering its label.
      el.style.translate = `calc(-50% + ${(x - u * width).toFixed(2)}px) calc(-50% + ${(y - v * height).toFixed(2)}px)`;
    }
    for (const { el, uv: [u1 = 0, v1 = 0, u2 = 0, v2 = 0] } of lines) {
      const [x1, y1, x2, y2] = mapSkyLine(map, u1, v1, u2, v2) ?? [-9999, -9999, -9999, -9999];
      el.setAttribute('x1', x1.toFixed(2));
      el.setAttribute('y1', y1.toFixed(2));
      el.setAttribute('x2', x2.toFixed(2));
      el.setAttribute('y2', y2.toFixed(2));
    }
    if (shown) placeTip(shown);
  };

  function show(el: HTMLElement): void {
    if (shown === el) return;
    hide();
    shown = el;
    el.classList.add('active');
    const constellation = el.dataset.constellation;
    if (el.dataset.section !== undefined) {
      // A name: its description, and its lines brighten.
      for (const { el: line } of lines) line.classList.toggle('hot', line.dataset.constellation === constellation);
      if (tipTitle) tipTitle.textContent = '';
    } else if (tipTitle) tipTitle.textContent = el.dataset.title ?? '';
    if (tipMeta) tipMeta.textContent = el.dataset.meta ?? '';
    if (tipSummary) tipSummary.textContent = el.dataset.summary ?? '';
    tip!.hidden = false;
    placeTip(el);
  }

  function hide(): void {
    if (!shown) return;
    shown.classList.remove('active');
    for (const { el } of lines) el.classList.remove('hot');
    shown = null;
    tip!.hidden = true;
  }

  /** Beside the star, on whichever side has room; above a name. Kept inside the screen. */
  function placeTip(el: HTMLElement): void {
    const box = layer!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2 - box.left;
    const cy = r.top + r.height / 2 - box.top;
    const w = tip!.offsetWidth;
    const h = tip!.offsetHeight;
    const pad = 12;
    let x: number;
    let y: number;
    if (el.dataset.section !== undefined) {
      // Above the name: the constellation itself is below it.
      x = cx - w / 2;
      y = r.top - box.top - h - 6;
    } else {
      const gap = 16;
      if (cx + gap + w <= box.width - pad) {
        x = cx + gap;
        y = cy - h / 2;
      } else if (cx - gap - w >= pad) {
        x = cx - gap - w;
        y = cy - h / 2;
      } else {
        // Too narrow for either side (a phone): below the star, or above it near the bottom.
        x = cx - w / 2;
        y = cy + gap + h <= box.height - pad ? cy + gap : cy - gap - h;
      }
    }
    x = Math.min(Math.max(pad, x), box.width - w - pad);
    y = Math.min(Math.max(pad, y), box.height - h - pad);
    tip!.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  }

  // Mouse: hover shows, leaving hides (unless the keyboard put the label there).
  layer.addEventListener('pointerover', (e) => {
    const t = targetOf(e.target);
    if (t && e.pointerType === 'mouse') show(t);
  });
  layer.addEventListener('pointerout', (e) => {
    const t = targetOf(e.target);
    if (t && e.pointerType === 'mouse' && t === shown && !t.classList.contains('focused')) hide();
  });

  // Touch: a tap anywhere else closes the label.
  root.addEventListener(
    'pointerdown',
    (e) => {
      pointerType = e.pointerType;
      if (!targetOf(e.target) && armed) {
        armed = null;
        hide();
      }
    },
    { capture: true },
  );

  layer.addEventListener('click', (e) => {
    const t = targetOf(e.target);
    if (!t) return;
    if (pointerType !== 'mouse' && armed !== t) {
      armed = t;
      show(t);
      return;
    }
    armed = null;
    hide();
    open(hrefOf(t));
  });

  // Keyboard: the hidden list's focus shows on the sky. Only keyboard focus (:focus-visible):
  // closing a panel by tap or click also returns focus to the star's link, and a label shown then
  // would be cleared by the next tap's focus change, which makes Chrome drop that tap's click.
  nav?.addEventListener('focusin', (e) => {
    const link = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-nav]') : null;
    const t = link ? targets.get(link.dataset.nav ?? '') : undefined;
    if (!t || !link?.matches(':focus-visible')) return;
    t.classList.add('focused');
    show(t);
  });
  nav?.addEventListener('focusout', (e) => {
    const link = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-nav]') : null;
    const t = link ? targets.get(link.dataset.nav ?? '') : undefined;
    if (!t) return;
    t.classList.remove('focused');
    if (shown === t) hide();
  });

  return {
    place(place) {
      if (place === 'sky') return;
      armed = null;
      hide();
    },
    uvOf(href) {
      const el = targets.get(href);
      if (!el) return null;
      const [u = 0.5, v = 0.5] = uv(el);
      return [u, v];
    },
    hideLabel() {
      armed = null;
      hide();
    },
  };
}

function targetOf(node: EventTarget | null): HTMLElement | null {
  return node instanceof Element ? node.closest<HTMLElement>(TARGET) : null;
}

/** A star's item page, or a name's section page. */
function hrefOf(el: HTMLElement): string {
  return el.dataset.star ?? el.dataset.section ?? '';
}
