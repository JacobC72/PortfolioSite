/**
 * State shared between the scene island and the page around it, without either importing the
 * other: the landing script writes the look-up progress and parallax; the scene reads them each
 * frame and reports where the signpost card is on screen. Kept on `window`, so the island's
 * bundle and the page script's bundle always share one copy (and Playwright can read it).
 */
import type { SkyMap } from '../sky/project';

export interface ViewState {
  /** Eased look-up progress: 0 = the ground, 1 = the sky. */
  lift: number;
  /** Parallax offsets, −1 to 1 (mouse or device tilt). */
  parallaxX: number;
  parallaxY: number;
  /**
   * Called by the scene every frame with the signpost card's corners in CSS pixels
   * (top left, top right, bottom right, bottom left), so the HTML text can follow it.
   */
  onSign: ((quad: number[]) => void) | null;
  /**
   * Called by the scene every frame with the map from the sky region to the screen (skyMap in
   * src/sky/project.ts), so the constellations follow the real sky (SN-2). The region is what fills
   * the screen when looking up at rest; part of it may be behind the camera.
   */
  onSky: ((map: SkyMap) => void) | null;
  /**
   * The fly-to (SN-3): the star the camera turns to, in sky-region fractions, and how far it has
   * flown in (0 = the open sky, 1 = at the star; already eased by the page).
   */
  focus: { u: number; v: number; zoom: number };
  /**
   * Leaves the signpost card out of the frame. Only `npm run data:poster` sets it: it shoots the
   * ground with and without the card, for a card-free poster and the card's cut-out.
   */
  hideSign?: boolean;
  /** The moment the sky shows (SKY-1), as an ISO string, written by the scene when it changes. */
  skyTime?: string;
  /** The moon now (SKY-3), written by the scene when it is recomputed; the readout names it. */
  moon?: { phase: string; illuminated: number; altitude: number };
  /**
   * The Kp the aurora shows (SKY-4): `?kp=`, the hero value on other deterministic links, or the
   * live value. null when the live value couldn't be had (the readout then leaves Kp out);
   * absent while it is being fetched.
   */
  kp?: number | null;
  /** Shooting stars seen since the page opened (SKY-6), counted by the scene; for tests. */
  meteors?: number;
}

declare global {
  interface Window {
    __view?: ViewState;
  }
}

export function getView(): ViewState {
  window.__view ??= { lift: 0, parallaxX: 0, parallaxY: 0, onSign: null, onSky: null, focus: { u: 0.5, v: 0.5, zoom: 0 } };
  return window.__view;
}
