/**
 * Window events from the scene island to the page around it. Kept in their own module so the
 * landing script can import them without pulling in three.js.
 */

/** The first complete frame has rendered: the poster can crossfade to the canvas (LS-1). */
export const SCENE_READY = 'scene:ready';
/** Neither WebGPU nor WebGL 2 could start: the poster stays. */
export const SCENE_FAILED = 'scene:failed';
/** The moon or Kp in `window.__view` changed: the readout (SKY-5) redraws. */
export const SKY_STATE = 'sky:state';
