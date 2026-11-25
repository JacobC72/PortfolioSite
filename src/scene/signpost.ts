/**
 * The landing's signpost (LS-6): a cut-out image (public/scene/signpost.webp, made by
 * `npm run data:signpost`) drawn on a card in the scene's foreground, with the marker's HTML text
 * fitted onto its blank boards. No three.js here, so the page can import it too.
 *
 * The card faces the camera at a fixed distance, placed so that at rest (looking at the ground,
 * no parallax) it covers an exact rectangle of the screen, set per composition in look.ts. CSS
 * puts the text there over the poster; once the scene runs, it projects the card's corners each
 * frame and the page maps the text onto them (cardTransform).
 */

/** The cut-out image, in its own pixels. */
export const SIGNPOST_IMAGE = { src: '/scene/signpost.webp', width: 896, height: 1200 } as const;

/** A text area on one board: a rectangle in image pixels, rotated `angle` degrees about its centre. */
export interface Board {
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
}

/**
 * The boards of the current image, measured from its alpha (text areas stop short of the arms'
 * points). Edit these with the image. The primary exit, Look up, takes the board nearest the
 * lantern: warm means clickable.
 */
export const BOARDS = {
  /** The wide top board: name and one-liner. It slopes down to the right by about 2°. */
  name: { x: 252, y: 146, w: 380, h: 220, angle: 1.8 },
  /** First arm, pointing right. */
  cv: { x: 326, y: 432, w: 272, h: 104, angle: -0.3 },
  /** Second arm, pointing right, lit by the lantern. */
  lookUp: { x: 322, y: 605, w: 286, h: 103, angle: 0.4 },
  /** Third arm, pointing left (its point is at the left; the post at the right). */
  contact: { x: 210, y: 780, w: 160, h: 106, angle: 0 },
} satisfies Record<string, Board>;

/** The lantern's flame in the image, pixels: the centre of its glow in the scene. */
export const LANTERN = { x: 752, y: 698 };

/** Where the card sits on screen at rest, as fractions of the canvas. */
export interface SignPlacement {
  /** Horizontal centre of the image, fraction of the width. */
  signX: number;
  /** Top edge of the image, fraction of the height (its foot runs out of the frame). */
  signTop: number;
  /** Height of the image, fraction of the canvas height. */
  signHeight: number;
}

/** Distance of the card from the camera, metres (beyond the near plane, nearer than any ground). */
export const SIGN_DISTANCE = 8;

/**
 * The card's centre and size in the camera's own frame (x right, y up, looking down −z), so it
 * covers the placement's rectangle exactly. `fov` is vertical, in degrees; `aspect` is width/height.
 */
export function cardInCamera(p: SignPlacement, fov: number, aspect: number, distance = SIGN_DISTANCE) {
  const halfH = distance * Math.tan((fov * Math.PI) / 360);
  const halfW = halfH * aspect;
  const height = p.signHeight * 2 * halfH;
  const width = (height * SIGNPOST_IMAGE.width) / SIGNPOST_IMAGE.height;
  const top = (1 - 2 * p.signTop) * halfH;
  return { x: (2 * p.signX - 1) * halfW, y: top - height / 2, z: -distance, width, height };
}

/** The card's rectangle at rest in CSS pixels, for a canvas of `width` × `height`. */
export function restRect(p: SignPlacement, width: number, height: number) {
  const h = p.signHeight * height;
  const w = (h * SIGNPOST_IMAGE.width) / SIGNPOST_IMAGE.height;
  return { left: p.signX * width - w / 2, top: p.signTop * height, width: w, height: h };
}

/**
 * CSS `matrix3d` (column-major, 16 numbers) mapping a `w` × `h` box, with transform-origin at its
 * top left, onto a quadrilateral: the box's corners (top left, top right, bottom right, bottom
 * left) go to `quad`, given as [x0, y0, x1, y1, x2, y2, x3, y3] in the box's own coordinates.
 * A projective map (Heckbert's square-to-quad), so text follows the card's perspective exactly.
 */
export function quadTransform(w: number, h: number, quad: readonly number[]): number[] {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0, x2 = 0, y2 = 0, x3 = 0, y3 = 0] = quad;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  let g = 0;
  let k = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    k = (dx1 * sy - sx * dy1) / den;
  }
  // Unit square → quad: x = (a·u + b·v + c) / (g·u + k·v + 1), and likewise y with d, e, f.
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + k * x3;
  const c = x0;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + k * y3;
  const f = y0;
  // Box → unit square: u = x / w, v = y / h.
  return [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, c, f, 0, 1];
}
