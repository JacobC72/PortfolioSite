import { describe, expect, it } from 'vitest';
import { LOOK } from '../src/scene/look';
import { BOARDS, cardInCamera, quadTransform, restRect, SIGNPOST_IMAGE } from '../src/scene/signpost';

/** Applies a CSS matrix3d (column-major) to a 2D point, with the perspective divide. */
function apply(m: number[], x: number, y: number): [number, number] {
  const w = (m[3] ?? 0) * x + (m[7] ?? 0) * y + (m[15] ?? 1);
  return [((m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[12] ?? 0)) / w, ((m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[13] ?? 0)) / w];
}

describe('quadTransform (text follows the card, LS-6)', () => {
  it('maps the box corners onto a perspective quad', () => {
    const quad = [10, 20, 300, 5, 320, 260, 0, 240];
    const m = quadTransform(200, 100, quad);
    const corners: [number, number][] = [
      [0, 0],
      [200, 0],
      [200, 100],
      [0, 100],
    ];
    corners.forEach(([x, y], i) => {
      const [px, py] = apply(m, x, y);
      expect(px).toBeCloseTo(quad[i * 2] ?? NaN, 6);
      expect(py).toBeCloseTo(quad[i * 2 + 1] ?? NaN, 6);
    });
  });

  it('is the identity when the quad is the box itself', () => {
    const m = quadTransform(200, 100, [0, 0, 200, 0, 200, 100, 0, 100]);
    expect(m.map((v) => +v.toFixed(9))).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });
});

describe('signpost card', () => {
  it('projects onto the same rectangle CSS gives the text layer, in both compositions', () => {
    for (const [c, w, h] of [
      [LOOK.landscape, 1440, 900],
      [LOOK.portrait, 390, 844],
    ] as const) {
      const card = cardInCamera(c, c.fov, w / h);
      const f = 1 / Math.tan((c.fov * Math.PI) / 360); // perspective projection, vertical fov
      const toScreen = (x: number, y: number): [number, number] => [
        ((f * x) / (w / h) / -card.z + 1) * 0.5 * w,
        (1 - (f * y) / -card.z) * 0.5 * h,
      ];
      const [left, top] = toScreen(card.x - card.width / 2, card.y + card.height / 2);
      const [right, bottom] = toScreen(card.x + card.width / 2, card.y - card.height / 2);
      const rect = restRect(c, w, h);
      expect(left).toBeCloseTo(rect.left, 6);
      expect(top).toBeCloseTo(rect.top, 6);
      expect(right - left).toBeCloseTo(rect.width, 6);
      expect(bottom - top).toBeCloseTo(rect.height, 6);
    }
  });

  it('runs out of the bottom of the frame, so its foot is never seen', () => {
    for (const c of [LOOK.landscape, LOOK.portrait]) expect(c.signTop + c.signHeight).toBeGreaterThan(1);
  });

  it('has every board inside the image', () => {
    for (const b of Object.values(BOARDS)) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(SIGNPOST_IMAGE.width);
      expect(b.y + b.h).toBeLessThanOrEqual(SIGNPOST_IMAGE.height);
    }
  });
});
