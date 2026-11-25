/**
 * Parallax (LS-5): the view shifts slightly with the mouse on desktop and with the phone's tilt,
 * like looking through a window. Writes damped offsets (−1 to 1) to the shared view state; the
 * scene turns them into a small camera move, so the near signpost shifts against the far
 * mountains. Off with reduced motion.
 */
import { getView } from '../scene/view';

/** Degrees of phone tilt, from where it was first held, for a full offset. */
const TILT_RANGE = 20;
/** How fast the view follows (per second); low enough to feel like a gimbal, not a cursor. */
const FOLLOW = 3;

type OrientationPermission = { requestPermission?: () => Promise<'granted' | 'denied'> };

export function clamp1(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

/** Moves `current` towards `target` with exponential damping over `dt` seconds. */
export function damp(current: number, target: number, dt: number, rate = FOLLOW): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/**
 * Starts parallax on `stage`. Returns `requestTilt`, to call from a touch gesture: iOS only lets
 * a page read the device's tilt after asking, and only from a user gesture.
 */
export function initParallax(stage: HTMLElement): { requestTilt: () => void } {
  const view = getView();
  let tx = 0;
  let ty = 0;
  let frame = 0;
  let last = 0;

  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    view.parallaxX = damp(view.parallaxX, tx, dt);
    view.parallaxY = damp(view.parallaxY, ty, dt);
    const settled = Math.abs(view.parallaxX - tx) < 1e-3 && Math.abs(view.parallaxY - ty) < 1e-3;
    frame = settled ? 0 : requestAnimationFrame(tick);
  };
  const aim = (x: number, y: number) => {
    tx = clamp1(x);
    ty = clamp1(y);
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    aim((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  });
  // Mouse leaves the window: drift back to centre.
  document.documentElement.addEventListener('mouseleave', () => aim(0, 0));

  let base: { beta: number; gamma: number } | null = null;
  const onOrientation = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    base ??= { beta: e.beta, gamma: e.gamma };
    aim((e.gamma - base.gamma) / TILT_RANGE, (e.beta - base.beta) / TILT_RANGE);
  };

  let asked = false;
  const requestTilt = () => {
    if (asked || typeof DeviceOrientationEvent === 'undefined') return;
    asked = true;
    const ask = (DeviceOrientationEvent as unknown as OrientationPermission).requestPermission;
    if (!ask) {
      window.addEventListener('deviceorientation', onOrientation);
      return;
    }
    void ask()
      .then((state) => {
        if (state === 'granted') window.addEventListener('deviceorientation', onOrientation);
      })
      .catch(() => undefined);
  };
  // Android and others don't ask: listen straight away.
  if (!(DeviceOrientationEvent as unknown as OrientationPermission | undefined)?.requestPermission) requestTilt();

  return { requestTilt };
}
