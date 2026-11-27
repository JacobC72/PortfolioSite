import { describe, expect, it } from 'vitest';
import { mapPoint, quadTransform, unmapPoint } from '../src/sky/project';

/** The sky region at rest: exactly the screen. */
const screen = [0, 0, 1440, 0, 1440, 900, 0, 900];
/** A region seen in perspective, as when the view tilts and turns. */
const tilted = [120, 40, 1380, 90, 1300, 860, 60, 800];

describe('sky projection (SN-2: the constellations follow the camera)', () => {
  it('maps region fractions to the screen one to one at rest', () => {
    expect(mapPoint(screen, 0, 0)).toEqual([0, 0]);
    expect(mapPoint(screen, 0.25, 0.5)).toEqual([360, 450]);
    expect(mapPoint(screen, 1, 1)).toEqual([1440, 900]);
  });

  it('puts the region corners on the quad corners', () => {
    const corners: [number, number][] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    corners.forEach(([u, v], i) => {
      const [x, y] = mapPoint(tilted, u, v);
      expect(x).toBeCloseTo(tilted[2 * i] ?? NaN, 9);
      expect(y).toBeCloseTo(tilted[2 * i + 1] ?? NaN, 9);
    });
  });

  it('round-trips: unmapPoint undoes mapPoint', () => {
    for (const [u, v] of [
      [0.1, 0.2],
      [0.5, 0.5],
      [0.93, 0.07],
      [0.4, 0.88],
    ] as const) {
      const [x, y] = mapPoint(tilted, u, v);
      const [u2, v2] = unmapPoint(tilted, x, y);
      expect(u2).toBeCloseTo(u, 9);
      expect(v2).toBeCloseTo(v, 9);
    }
  });

  it('agrees with the CSS matrix the signpost uses', () => {
    const m = quadTransform(1440, 900, tilted);
    const [px, py] = [720, 300];
    // matrix3d is column-major: x' = m0·x + m4·y + m12, w = m3·x + m7·y + m15.
    const w = (m[3] ?? 0) * px + (m[7] ?? 0) * py + (m[15] ?? 0);
    const x = ((m[0] ?? 0) * px + (m[4] ?? 0) * py + (m[12] ?? 0)) / w;
    const y = ((m[1] ?? 0) * px + (m[5] ?? 0) * py + (m[13] ?? 0)) / w;
    const [ex, ey] = mapPoint(tilted, px / 1440, py / 900);
    expect(x).toBeCloseTo(ex, 6);
    expect(y).toBeCloseTo(ey, 6);
  });
});
