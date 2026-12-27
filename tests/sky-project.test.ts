import { describe, expect, it } from 'vitest';
import { LOOK } from '../src/scene/look';
import { rotate, toCamera, toWorld, turnTo, type Vec } from '../src/sky/focus';
import { mapPoint, mapSky, mapSkyLine, quadTransform, skyMap, unmapPoint } from '../src/sky/project';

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

describe('the sky map while flown in to a star (SN-3)', () => {
  const { landscape: c, focus } = LOOK;
  /** The map with the camera turned to (u, v), as Scene.tsx reports it. */
  function flownTo(u: number, v: number, aspect: number) {
    const rest = { yaw: c.yaw, pitch: c.skyPitch, fov: c.fov };
    const turn = turnTo(rest, aspect, u, v, c.focusX, c.focusY, focus.fovScale);
    const h = Math.tan((c.fov * Math.PI) / 360);
    const corner = (x: number, y: number): Vec =>
      toCamera(rotate(toWorld([x * h * aspect, y * h, -1], c.yaw, c.skyPitch), turn.axis, -turn.angle), c.yaw, c.skyPitch);
    const scale = 1 / Math.tan((turn.fov * Math.PI) / 360);
    return skyMap(corner(-1, 1), corner(1, 1), corner(-1, -1), scale / aspect, scale, 900 * aspect, 900);
  }

  it('puts the star on the focus point, even at the far edge where a corner is behind the camera', () => {
    for (const aspect of [1.6, 1.78, 2.33])
      for (const [u, v] of [[0.9, 0.925], [0.95, 0.95], [0.5, 0.5], [0.05, 0.05]] as const) {
        const at = mapSky(flownTo(u, v, aspect), u, v);
        expect(at?.[0], `${u} ${v} ${aspect}`).toBeCloseTo(c.focusX * 900 * aspect, 4);
        expect(at?.[1]).toBeCloseTo(c.focusY * 900, 4);
      }
  });

  it('leaves out points behind the camera and cuts lines there', () => {
    const map = flownTo(0.95, 0.95, 2.33);
    expect(mapSky(map, 0, 0)).toBeNull();
    const line = mapSkyLine(map, 0.95, 0.95, 0, 0);
    expect(line?.every(Number.isFinite)).toBe(true);
    expect(line?.slice(0, 2)).toEqual(mapSky(map, 0.95, 0.95));
    expect(mapSkyLine(map, 0, 0, 0.01, 0.01)).toBeNull();
  });
});
