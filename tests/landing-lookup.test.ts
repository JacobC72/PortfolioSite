import { describe, expect, it } from 'vitest';
import { ease, FADE_SECONDS, LookUp, TILT_SECONDS, type Frame } from '../src/landing/lookup';

/** Steps at 60 fps until still, returning every frame and the time taken. */
function run(l: LookUp, limit = 10): { frames: Frame[]; seconds: number } {
  const frames: Frame[] = [];
  let seconds = 0;
  while (l.moving && seconds < limit) {
    frames.push(l.step(1 / 60));
    seconds += 1 / 60;
  }
  return { frames, seconds };
}

describe('ease', () => {
  it('starts and ends at rest and never goes backwards (no bounce)', () => {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    let last = 0;
    for (let i = 1; i <= 100; i++) {
      const v = ease(i / 100);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
    // Slow at both ends: the first and last steps are much smaller than the middle one.
    expect(ease(0.01)).toBeLessThan(0.001);
    expect(1 - ease(0.99)).toBeLessThan(0.001);
  });
});

describe('look up with motion (LU-1, LU-2)', () => {
  it('tilts to the sky in 1.2 to 2 seconds, eased', () => {
    expect(TILT_SECONDS).toBeGreaterThanOrEqual(1.2);
    expect(TILT_SECONDS).toBeLessThanOrEqual(2);
    const l = new LookUp(false);
    l.up();
    const { frames, seconds } = run(l);
    expect(seconds).toBeCloseTo(TILT_SECONDS, 1);
    expect(frames.at(-1)).toEqual({ lift: 1, curtain: 0, place: 'sky' });
    expect(frames[0]?.place).toBe('rising');
    // A real tilt: many intermediate pitches, never a cut.
    expect(frames.filter((f) => f.lift > 0.05 && f.lift < 0.95).length).toBeGreaterThan(40);
  });

  it('comes back down the same way', () => {
    const l = new LookUp(false);
    l.up();
    run(l);
    l.down();
    const { frames } = run(l);
    expect(frames[0]?.place).toBe('falling');
    expect(frames.at(-1)).toEqual({ lift: 0, curtain: 0, place: 'ground' });
  });

  it('reverses mid-tilt from where it is, without jumping', () => {
    const l = new LookUp(false);
    l.up();
    for (let i = 0; i < 30; i++) l.step(1 / 60);
    const before = l.frame().lift;
    l.down();
    const after = l.step(1 / 60);
    expect(after.place).toBe('falling');
    expect(after.lift).toBeLessThan(before);
    expect(before - after.lift).toBeLessThan(0.05);
    expect(run(l).frames.at(-1)?.place).toBe('ground');
  });

  it('ignores a request for where it already is', () => {
    const l = new LookUp(false);
    l.down();
    expect(l.moving).toBe(false);
    expect(l.frame().place).toBe('ground');
  });
});

describe('look up with reduced motion (LU-5)', () => {
  it('fades to black, cuts, and fades back: the camera never passes through a tilt', () => {
    const l = new LookUp(true);
    l.up();
    const { frames, seconds } = run(l);
    expect(seconds).toBeCloseTo(2 * FADE_SECONDS, 1);
    expect(frames.every((f) => f.lift === 0 || f.lift === 1)).toBe(true);
    const cut = frames.findIndex((f) => f.lift === 1);
    // The cut happens behind a fully dark screen.
    expect(frames[cut]?.curtain).toBeGreaterThan(0.95);
    expect(Math.max(...frames.map((f) => f.curtain))).toBeGreaterThan(0.95);
    expect(frames.at(-1)).toEqual({ lift: 1, curtain: 0, place: 'sky' });
  });

  it('turns back before the cut without ever cutting', () => {
    const l = new LookUp(true);
    l.up();
    for (let i = 0; i < 10; i++) l.step(1 / 60);
    l.down();
    const { frames } = run(l);
    expect(frames.every((f) => f.lift === 0)).toBe(true);
    expect(frames.at(-1)?.place).toBe('ground');
  });

  it('still ends in the right place when the request flips after the cut', () => {
    const l = new LookUp(true);
    l.up();
    for (let i = 0; i < 30; i++) l.step(1 / 60); // past the cut, fading back in at the sky
    l.down();
    const { frames } = run(l);
    expect(frames.at(-1)).toEqual({ lift: 0, curtain: 0, place: 'ground' });
    expect(frames.every((f) => f.lift === 0 || f.lift === 1)).toBe(true);
  });
});

describe('starting in the sky (/sky and item pages, PG-3)', () => {
  it.each([false, true])('is already up and still (reduced motion: %s), and can look down', (reduced) => {
    const l = new LookUp(reduced, 1);
    expect(l.frame()).toEqual({ lift: 1, curtain: 0, place: 'sky' });
    expect(l.moving).toBe(false);
    l.up();
    expect(l.moving).toBe(false);
    l.down();
    expect(run(l).frames.at(-1)).toEqual({ lift: 0, curtain: 0, place: 'ground' });
  });
});
