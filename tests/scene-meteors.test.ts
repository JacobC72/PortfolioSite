import { describe, expect, it } from 'vitest';
import {
  makeMeteor,
  MeteorClock,
  meteorEnd,
  meteorEnvelope,
  meteorMode,
  meteorsPerMinute,
  nextGap,
  showerBoost,
  SHOWERS,
} from '../src/scene/meteors';
import { mulberry32 } from '../src/scene/random';

const TIMING = { gapMin: 20, gapMax: 60 };
const at = (iso: string) => new Date(iso);

describe('shower table (SKY-6)', () => {
  it('lists the seven major showers', () => {
    expect(SHOWERS.map((s) => s.name)).toEqual([
      'Quadrantids',
      'Lyrids',
      'Eta Aquariids',
      'Perseids',
      'Orionids',
      'Leonids',
      'Geminids',
    ]);
  });

  it('a quiet night has no boost', () => {
    expect(showerBoost(at('2026-07-01T23:00:00Z'))).toBeCloseTo(1, 3);
    expect(showerBoost(at('2026-03-01T23:00:00Z'))).toBeCloseTo(1, 3);
  });

  it('the rate near the Geminids peak beats a quiet night', () => {
    const peak = meteorsPerMinute(at('2026-12-14T02:00:00Z'), TIMING);
    const quiet = meteorsPerMinute(at('2026-07-01T23:00:00Z'), TIMING);
    expect(peak).toBeGreaterThan(3 * quiet);
    expect(showerBoost(at('2026-12-14T00:00:00Z'))).toBeCloseTo(4, 1);
  });

  it('the boost falls away from a peak', () => {
    const peak = showerBoost(at('2026-08-12T00:00:00Z'));
    const near = showerBoost(at('2026-08-14T00:00:00Z'));
    const far = showerBoost(at('2026-08-25T00:00:00Z'));
    expect(peak).toBeGreaterThan(near);
    expect(near).toBeGreaterThan(far);
    expect(far).toBeCloseTo(1, 2);
  });

  it('finds a peak across the new year (the Quadrantids from 31 December)', () => {
    expect(showerBoost(at('2026-12-31T00:00:00Z'))).toBeCloseTo(1, 2);
    expect(showerBoost(at('2027-01-03T18:00:00Z'))).toBeGreaterThan(2);
    // A year boundary on the other side: early January still sees last month's Geminids fade.
    expect(showerBoost(at('2027-01-04T00:00:00Z'))).toBeCloseTo(showerBoost(at('2026-01-04T00:00:00Z')), 6);
  });

  it('about one a minute on a quiet night (one every 20 to 60 s, LS-7)', () => {
    expect(meteorsPerMinute(at('2026-07-01T23:00:00Z'), TIMING)).toBeCloseTo(1.5, 1);
  });
});

describe('gaps and paths', () => {
  it('gaps stay inside 20 to 60 s on a quiet night and shrink with the boost', () => {
    const rand = mulberry32(7);
    for (let i = 0; i < 500; i++) {
      const g = nextGap(rand, 1, TIMING);
      expect(g).toBeGreaterThanOrEqual(20);
      expect(g).toBeLessThanOrEqual(60);
    }
    expect(nextGap(() => 0.5, 4, TIMING)).toBeCloseTo(10, 6);
    expect(nextGap(() => 0, 100, TIMING)).toBe(3);
  });

  it('meteors start in the upper part of the frame and fall', () => {
    const rand = mulberry32(3);
    for (let i = 0; i < 500; i++) {
      const m = makeMeteor(rand);
      expect(Math.abs(m.start[0])).toBeLessThanOrEqual(0.75);
      expect(m.start[1]).toBeGreaterThanOrEqual(0.35);
      expect(m.start[1]).toBeLessThanOrEqual(0.9);
      expect(Math.sin(m.angle)).toBeLessThan(0);
      const end = meteorEnd(m, 16 / 9);
      expect(end[1]).toBeLessThan(m.start[1]);
    }
  });

  it('a path keeps its length in screen heights at any aspect', () => {
    const m = makeMeteor(mulberry32(1));
    for (const aspect of [0.46, 1, 1.6, 2.4]) {
      const [x, y] = meteorEnd(m, aspect);
      const dx = ((x - m.start[0]) * aspect) / 2;
      const dy = (y - m.start[1]) / 2;
      expect(Math.hypot(dx, dy)).toBeCloseTo(m.length, 6);
    }
  });

  it('the envelope rises quickly and fades', () => {
    expect(meteorEnvelope(0)).toBe(0);
    expect(meteorEnvelope(0.15)).toBeCloseTo(1, 6);
    expect(meteorEnvelope(0.5)).toBeLessThan(1);
    expect(meteorEnvelope(0.5)).toBeGreaterThan(0);
    expect(meteorEnvelope(1)).toBe(0);
  });
});

describe('meteorMode', () => {
  it('live visits get shooting stars', () => {
    expect(meteorMode({ deterministic: false, fixed: null, reducedMotion: false })).toBe('live');
  });
  it('none in deterministic mode unless asked', () => {
    expect(meteorMode({ deterministic: true, fixed: null, reducedMotion: false })).toBe('off');
    expect(meteorMode({ deterministic: true, fixed: 0.4, reducedMotion: false })).toBe('fixed');
  });
  it('none with reduced motion', () => {
    expect(meteorMode({ deterministic: false, fixed: null, reducedMotion: true })).toBe('off');
  });
});

describe('MeteorClock', () => {
  /** Counts the meteors over `minutes` of 60 fps frames. */
  function count(seed: number, boost: number, minutes: number) {
    const clock = new MeteorClock(mulberry32(seed), TIMING, boost);
    let n = 0;
    let overlap = false;
    let flying = false;
    for (let i = 0; i < minutes * 60 * 60; i++) {
      const f = clock.step(1 / 60, boost);
      if (f?.fresh) {
        if (flying) overlap = true;
        n++;
      }
      flying = f !== null && f.progress < 1;
    }
    return { n, overlap };
  }

  it('sends the same meteors for the same seed', () => {
    expect(count(5, 1, 10)).toEqual(count(5, 1, 10));
  });

  it('sends about 1.5 a minute on a quiet night, one at a time', () => {
    const { n, overlap } = count(11, 1, 60);
    expect(n / 60).toBeGreaterThan(1.2);
    expect(n / 60).toBeLessThan(1.8);
    expect(overlap).toBe(false);
  });

  it('sends more at the Geminids peak', () => {
    const boost = showerBoost(at('2026-12-14T00:00:00Z'));
    expect(count(11, boost, 60).n).toBeGreaterThan(3 * count(11, 1, 60).n);
  });

  it("reports progress from 0 to 1 over the meteor's duration", () => {
    const clock = new MeteorClock(() => 0.5, TIMING, 1);
    // rand() = 0.5: a 40 s wait, then a meteor lasting 0.8 s.
    expect(clock.step(39.9, 1)).toBeNull();
    const first = clock.step(0.2, 1);
    expect(first?.fresh).toBe(true);
    expect(first?.progress).toBe(0);
    const mid = clock.step(0.4, 1);
    expect(mid?.progress).toBeCloseTo(0.5, 6);
    expect(clock.step(0.5, 1)).toBeNull();
  });
});
