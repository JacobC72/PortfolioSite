/**
 * The fly-to's timing (SN-3, SN-4): eases the camera's focus between the open sky (zoom 0) and a
 * star (zoom 1), or from one star to the next. Pure logic, advanced by `step(dt)` like the look-up
 * (src/landing/lookup.ts), so it can be tested without a browser.
 *
 * With motion: 1.4 s, ease in and out (sine); a new request mid-glide starts from where the view
 * is, never jumping. With reduced motion: no camera move; the view fades to black, cuts to the new
 * focus and fades back.
 */
import { ease } from '../landing/lookup';

/** Seconds for a glide. */
export const GLIDE_SECONDS = 1.4;
/** Seconds for each half of the reduced-motion fade. */
export const GLIDE_FADE_SECONDS = 0.25;

/** Where the camera looks: a point of the sky region (fractions) and how far it has flown in. */
export interface Focus {
  u: number;
  v: number;
  zoom: number;
}

export class Glide {
  private from: Focus;
  private now: Focus;
  private target: Focus;
  /** Linear progress of the glide, 0 to 1 (with motion). */
  private t = 1;
  /** Reduced motion: seconds into the fade, or null when idle. */
  private fade: number | null = null;

  constructor(
    private readonly reducedMotion: boolean,
    start: Focus = { u: 0.5, v: 0.5, zoom: 0 },
  ) {
    this.from = { ...start };
    this.now = { ...start };
    this.target = { ...start };
  }

  /** Sets where to go. Opening from the open sky flies straight in (no slide across the sky). */
  to(target: Focus): void {
    if (same(target, this.target)) return;
    if (this.now.zoom === 0) this.now = { ...target, zoom: 0 };
    this.target = { ...target };
    if (this.reducedMotion) {
      if (this.fade === null) this.fade = 0;
      // After the cut, a changed target needs another fade (handled when this one ends).
      return;
    }
    this.from = { ...this.now };
    this.t = 0;
  }

  /** Back out to the open sky, from wherever it was going. */
  home(): void {
    this.to({ ...this.target, zoom: 0 });
  }

  get focus(): Focus {
    return { ...this.now };
  }

  /** Black over the view, 0 to 1 (reduced motion only). */
  get curtain(): number {
    if (this.fade === null) return 0;
    const f = this.fade / GLIDE_FADE_SECONDS;
    return f < 1 ? f : Math.max(0, 2 - f);
  }

  get moving(): boolean {
    return this.fade !== null || this.t < 1;
  }

  step(dt: number): Focus {
    if (this.reducedMotion) {
      if (this.fade !== null) {
        const before = this.fade;
        this.fade += dt;
        // Cut while the screen is black.
        if (before < GLIDE_FADE_SECONDS && this.fade >= GLIDE_FADE_SECONDS) this.now = { ...this.target };
        if (this.fade >= 2 * GLIDE_FADE_SECONDS) this.fade = same(this.now, this.target) ? null : 0;
      }
    } else if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / GLIDE_SECONDS);
      const k = ease(this.t);
      this.now = {
        u: this.from.u + (this.target.u - this.from.u) * k,
        v: this.from.v + (this.target.v - this.from.v) * k,
        zoom: this.from.zoom + (this.target.zoom - this.from.zoom) * k,
      };
      if (this.t === 1) this.now = { ...this.target };
    }
    return this.focus;
  }
}

function same(a: Focus, b: Focus): boolean {
  return a.u === b.u && a.v === b.v && a.zoom === b.zoom;
}
