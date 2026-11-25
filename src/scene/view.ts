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
}

declare global {
  interface Window {
    __view?: ViewState;
  }
}

export function getView(): ViewState {
  window.__view ??= { lift: 0, parallaxX: 0, parallaxY: 0, onSign: null };
  return window.__view;
}
