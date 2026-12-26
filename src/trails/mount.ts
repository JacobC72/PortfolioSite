/**
 * Brings a panel's trail (Trail.astro) to life once it scrolls into view: loads the view, swaps it in
 * for the still, and turns it by a sideways drag or its two buttons. The stage calls this for every
 * panel it shows. If anything fails (no WebGL 2, no network) the still simply stays.
 *
 * `data-state` on the figure: none (the still), "drawing", "done" or "failed".
 */
import type { TrailView } from './trail-view';

/** A drag across the whole frame turns the relief this far. */
const FULL_DRAG = Math.PI;
const BUTTON_TURN = Math.PI / 6;
/** Pixels a drag must go sideways before it turns anything, so a slanted swipe only scrolls. */
const SLOP = 6;

/** Returns a function that stops the view and frees its graphics memory. */
export function mountTrail(panel: HTMLElement, reduced: boolean): () => void {
  const figure = panel.querySelector<HTMLElement>('[data-trail]');
  const canvas = figure?.querySelector('canvas');
  if (!figure || !canvas) return () => undefined;
  let view: TrailView | null = null;
  let gone = false;

  const fail = () => {
    figure.dataset.state = 'failed';
  };
  const start = async () => {
    try {
      const { createTrailView } = await import('./trail-view');
      if (gone) return;
      const made = await createTrailView(canvas, {
        name: figure.dataset.trail ?? '',
        stretch: Number(figure.dataset.stretch),
        still: reduced,
        onFirstFrame: () => (figure.dataset.state = 'drawing'),
        onDone: () => (figure.dataset.state = 'done'),
        onLost: () => {
          if (!gone) fail();
        },
      });
      if (gone) made.dispose();
      else view = made;
    } catch (e) {
      console.warn('The trail stays a still:', e);
      if (!gone) fail();
    }
  };

  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      void start();
    },
    { threshold: 0.4 },
  );
  seen.observe(canvas);

  // CSS gives the canvas `touch-action: pan-y`: the browser keeps vertical swipes, which scroll the
  // panel (and cancel the pointer), and leaves sideways ones to us.
  let drag: { x: number; y: number; turning: boolean } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, turning: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || !e.isPrimary) return;
    const dx = e.clientX - drag.x;
    if (!drag.turning && (Math.abs(dx) < SLOP || Math.abs(dx) < Math.abs(e.clientY - drag.y))) return;
    if (dx === 0) return;
    view?.turn((dx / canvas.clientWidth) * FULL_DRAG, false);
    drag = { x: e.clientX, y: e.clientY, turning: true };
  });
  // Without this a sideways flick leaves the browser with a fling to stop, and it spends the next tap
  // on that: the tap never clicks. (A touch's pointermove comes before its touchmove.)
  canvas.addEventListener('touchmove', (e) => {
    if (drag?.turning && e.cancelable) e.preventDefault();
  }, { passive: false });
  for (const end of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(end, () => (drag = null));
  for (const button of figure.querySelectorAll<HTMLElement>('[data-turn]')) {
    button.addEventListener('click', () => view?.turn(Number(button.dataset.turn) * BUTTON_TURN, true));
  }

  return () => {
    gone = true;
    seen.disconnect();
    view?.dispose();
  };
}
