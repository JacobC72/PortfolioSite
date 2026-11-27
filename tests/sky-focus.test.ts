import { describe, expect, it } from 'vitest';
import { project, rotate, skyDirection, toCamera, toWorld, turnTo, type Aim, type Vec } from '../src/sky/focus';
import { LOOK } from '../src/scene/look';

const landscape: Aim = { yaw: LOOK.landscape.yaw, pitch: LOOK.landscape.skyPitch, fov: LOOK.landscape.fov };
const portrait: Aim = { yaw: LOOK.portrait.yaw, pitch: LOOK.portrait.skyPitch, fov: LOOK.portrait.fov };

/** Where a world direction lands on screen once the camera has made a turn from rest. */
function seen(d: Vec, rest: Aim, axis: Vec, angle: number, fov: number, aspect: number) {
  // The camera turned by (axis, angle): in its frame, the world is turned back.
  return project(toCamera(rotate(d, axis, -angle), rest.yaw, rest.pitch), fov, aspect);
}

describe('sky focus (SN-3)', () => {
  it('turns directions into the world and back', () => {
    const v: Vec = [0.3, -0.2, -0.93];
    const back = toCamera(toWorld(v, 226, 58), 226, 58);
    back.forEach((c, i) => expect(c).toBeCloseTo(v[i]!, 10));
  });

  it('puts a point of the sky region where it is at rest', () => {
    const [x, y] = project(toCamera(skyDirection(landscape, 1.6, 0.2, 0.7), landscape.yaw, landscape.pitch), landscape.fov, 1.6)!;
    expect(x).toBeCloseTo(0.2, 10);
    expect(y).toBeCloseTo(0.7, 10);
  });

  it('makes no turn when the star is already at the target and the view is not narrowed', () => {
    const t = turnTo(landscape, 1.6, 0.3, 0.45, 0.3, 0.45, 1);
    expect(t.angle).toBeCloseTo(0, 8);
    expect(t.fov).toBe(landscape.fov);
  });

  const cases = [
    { name: 'laptop', rest: landscape, aspect: 1440 / 900, x: LOOK.landscape.focusX, y: LOOK.landscape.focusY },
    { name: 'phone', rest: portrait, aspect: 390 / 844, x: LOOK.portrait.focusX, y: LOOK.portrait.focusY },
  ];
  const corners = [
    [0.05, 0.05],
    [0.95, 0.05],
    [0.5, 0.5],
    [0.05, 0.95],
    [0.95, 0.95],
  ] as const;
  for (const { name, rest, aspect, x, y } of cases) {
    it(`lands a star anywhere in the sky on the target point, with a small turn (${name})`, () => {
      for (const [u, v] of corners) {
        const t = turnTo(rest, aspect, u, v, x, y, 0.7);
        expect(t.fov).toBeCloseTo(rest.fov * 0.7, 10);
        expect(t.angle).toBeLessThan(rest.fov * (Math.PI / 180));
        const [sx, sy] = seen(skyDirection(rest, aspect, u, v), rest, t.axis, t.angle, t.fov, aspect)!;
        expect(sx).toBeCloseTo(x, 6);
        expect(sy).toBeCloseTo(y, 6);
      }
    });

    it(`keeps the sky upright: a star's neighbour stays on the same side (${name})`, () => {
      const t = turnTo(rest, aspect, 0.9, 0.1, x, y, 0.7);
      // A point a little to the right of the star on the sky stays to its right on screen.
      const [ax, ay] = seen(skyDirection(rest, aspect, 0.9, 0.1), rest, t.axis, t.angle, t.fov, aspect)!;
      const [bx, by] = seen(skyDirection(rest, aspect, 0.92, 0.1), rest, t.axis, t.angle, t.fov, aspect)!;
      expect(bx - ax).toBeGreaterThan(0);
      expect(Math.abs(Math.atan2(by - ay, bx - ax))).toBeLessThan(0.35);
    });
  }
});
