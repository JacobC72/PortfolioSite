/**
 * Input for the look-up transition (LU-1, LU-2, LU-4): wheel, swipe and keys, mapped to
 * "up" (to the sky) or "down" (to the ground). The mappers are pure; `attachInput` wires them to
 * the page and is called only by the landing script, so no other route is ever hijacked.
 */

export type Intent = 'up' | 'down';

/** Wheel movement below this (pixels) is noise, such as a resting finger on a trackpad. */
const WHEEL_MIN = 4;
/** Swipes shorter than this (CSS pixels) are taps or wobbles. */
export const SWIPE_MIN = 40;
/** A pause this long (ms) between wheel events ends a gesture. */
export const GESTURE_GAP = 250;

/** Scrolling down moves forward, into the sky; scrolling up comes back to the ground. */
export function wheelIntent(deltaY: number): Intent | null {
  if (Math.abs(deltaY) < WHEEL_MIN) return null;
  return deltaY > 0 ? 'up' : 'down';
}

/** A swipe up (the finger moves up the screen) looks up; a swipe down comes back. */
export function swipeIntent(startY: number, endY: number): Intent | null {
  const dy = startY - endY;
  if (Math.abs(dy) < SWIPE_MIN) return null;
  return dy > 0 ? 'up' : 'down';
}

export function keyIntent(key: string): Intent | null {
  if (key === 'ArrowUp') return 'up';
  if (key === 'ArrowDown') return 'down';
  return null;
}

/**
 * One intent per wheel gesture. A trackpad flick sends wheel events for a second or more
 * (inertia); without this the view would arrive in the sky and the tail of the same flick would
 * count again. A gesture ends after a GESTURE_GAP pause, or when it changes direction.
 */
export class WheelGesture {
  private last = -Infinity;
  private taken: Intent | null = null;

  feed(deltaY: number, timeMs: number): Intent | null {
    const intent = wheelIntent(deltaY);
    const fresh = timeMs - this.last > GESTURE_GAP;
    this.last = timeMs;
    if (intent === null) return null;
    if (fresh || intent !== this.taken) {
      this.taken = intent;
      return intent;
    }
    return null;
  }
}

/** True for elements that keep their own native scrolling (content panels, phase 3). */
function inScrollable(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-scrollable]') !== null;
}

/**
 * True when a key press belongs to a form field or a scrolling panel (whose arrows scroll it,
 * LU-4), or is a shortcut with a modifier.
 */
function ownedKey(e: KeyboardEvent): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey) return true;
  const t = e.target;
  if (inScrollable(t)) return true;
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

/**
 * Wires wheel, touch and keys on `stage` to `onIntent`. The wheel is hijacked here only (LU-4):
 * its default is prevented, except inside [data-scrollable], which scrolls natively.
 * Returns a function that removes the listeners.
 */
export function attachInput(stage: HTMLElement, onIntent: (i: Intent) => void, onGesture?: () => void): () => void {
  const gesture = new WheelGesture();
  const onWheel = (e: WheelEvent) => {
    if (inScrollable(e.target)) return;
    e.preventDefault();
    const intent = gesture.feed(e.deltaMode === 0 ? e.deltaY : e.deltaY * 16, e.timeStamp);
    if (intent) onIntent(intent);
  };

  let startY: number | null = null;
  const onTouchStart = (e: TouchEvent) => {
    startY = e.touches.length === 1 && !inScrollable(e.target) ? (e.touches[0]?.clientY ?? null) : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const end = e.changedTouches[0]?.clientY;
    if (startY === null || end === undefined) return;
    const intent = swipeIntent(startY, end);
    startY = null;
    onGesture?.();
    if (intent) onIntent(intent);
  };

  const onKey = (e: KeyboardEvent) => {
    if (ownedKey(e)) return;
    const intent = keyIntent(e.key);
    if (!intent) return;
    e.preventDefault();
    onIntent(intent);
  };

  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('touchstart', onTouchStart, { passive: true });
  stage.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('keydown', onKey);
  return () => {
    stage.removeEventListener('wheel', onWheel);
    stage.removeEventListener('touchstart', onTouchStart);
    stage.removeEventListener('touchend', onTouchEnd);
    window.removeEventListener('keydown', onKey);
  };
}
