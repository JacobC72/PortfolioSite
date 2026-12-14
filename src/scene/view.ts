/**
 * State shared between the scene island and the page around it, without either importing the
 * other: the landing script writes the look-up progress and parallax; the scene reads them each
 * frame and reports where the signpost card is on screen. Kept on `window`, so the island's
 * bundle and the page script's bundle always share one copy (and Playwright can read it).
 */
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
   * Called by the scene every frame with the sky region's corners in CSS pixels (same order),
   * so the constellations follow the real sky (SN-2). The region is what fills the screen when
   * looking up at rest; null while any of it is behind the camera.
   */
  onSky: ((quad: number[] | null) => void) | null;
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
