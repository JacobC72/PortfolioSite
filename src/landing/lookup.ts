/**
 * The look-up transition (LU-1, LU-2, LU-5): from the ground to the sky and back. Pure logic,
 * advanced by `step(dt)`, so it can be tested without a browser.
 *
 * With motion: a 1.6 s eased tilt (LU-1 asks for 1.2 to 2 s). A new request mid-tilt reverses
 * from where the view is, never jumping. With reduced motion (LU-5): no camera move at all; the
 * view fades to black, cuts to the other place, and fades back.
 */

/** Seconds for the tilt. */
export const TILT_SECONDS = 1.6;
/** Seconds for each half of the reduced-motion crossfade (to black, then back). */
export const FADE_SECONDS = 0.4;

/** Ease in and out (sine): starts and ends at rest, like a camera on a slow gimbal. */
export function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return (1 - Math.cos(Math.PI * c)) / 2;
}

/** Where the view is: on the ground, in the sky, or on its way to one of them. */
export type Place = 'ground' | 'rising' | 'sky' | 'falling';

export interface Frame {
  /** Eased progress: 0 = ground, 1 = sky. Drives the camera pitch. */
  lift: number;
  /** Black curtain over the view, 0 to 1 (reduced motion only). */
  curtain: number;
  place: Place;
}

export class LookUp {
  /** Linear progress of the tilt, 0 to 1; eased into `lift`. */
  private t = 0;
  private target: 0 | 1 = 0;
  /** Reduced motion: seconds into the current fade (0 to 2 × FADE_SECONDS), or null when idle. */
  private fade: number | null = null;

  /** `start` is where the view begins: 0 on the ground (`/`), 1 in the sky (`/sky`, item pages). */
  constructor(
    private readonly reducedMotion: boolean,
    start: 0 | 1 = 0,
  ) {
    this.t = this.target = start;
  }

  up(): void {
    this.go(1);
  }

  down(): void {
    this.go(0);
  }

  /** Where the view is now. */
  frame(): Frame {
    const curtain =
      this.fade === null ? 0 : this.fade < FADE_SECONDS ? this.fade / FADE_SECONDS : Math.max(0, 2 - this.fade / FADE_SECONDS);
    return { lift: ease(this.t), curtain, place: this.place() };
  }

  /** True while anything is still moving (the page keeps its animation frame loop going). */
  get moving(): boolean {
    return this.fade !== null || this.t !== this.target;
  }

  /** Advances by `dt` seconds and returns the new frame. */
  step(dt: number): Frame {
    if (this.reducedMotion) {
      if (this.fade !== null) {
        const before = this.fade;
        this.fade += dt;
        // Cut while the screen is black.
        if (before < FADE_SECONDS && this.fade >= FADE_SECONDS) this.t = this.target;
        // Done; unless the request changed after the cut, which needs one more fade.
        if (this.fade >= 2 * FADE_SECONDS) this.fade = this.t === this.target ? null : 0;
      }
    } else if (this.t !== this.target) {
      const d = dt / TILT_SECONDS;
      this.t = this.target > this.t ? Math.min(this.target, this.t + d) : Math.max(this.target, this.t - d);
    }
    return this.frame();
  }

  private go(target: 0 | 1): void {
    if (this.target === target) return;
    this.target = target;
    if (this.reducedMotion) {
      // Already fading towards the other place, and not yet cut: turn back without cutting.
      if (this.fade !== null && this.fade < FADE_SECONDS && this.t === target) this.fade = 2 * FADE_SECONDS - this.fade;
      else if (this.fade === null) this.fade = 0;
    }
  }

  private place(): Place {
    if (!this.moving) return this.t === 1 ? 'sky' : 'ground';
    return this.target === 1 ? 'rising' : 'falling';
  }
}
