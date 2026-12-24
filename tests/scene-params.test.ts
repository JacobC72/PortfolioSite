import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED, parseSceneParams } from '../src/scene/params';
import { mulberry32, streamFor } from '../src/scene/random';

describe('deterministic mode parameters (SKY-7)', () => {
  it('is off with no parameters', () => {
    const p = parseSceneParams('');
    expect(p).toMatchObject({ time: null, seed: DEFAULT_SEED, kp: null, deterministic: false, quality: null, perf: false });
  });

  it('parses t, seed and kp, and turns deterministic mode on', () => {
    const p = parseSceneParams('?t=2026-02-14T20:30:00Z&seed=42&kp=5');
    expect(p.time?.toISOString()).toBe('2026-02-14T20:30:00.000Z');
    expect(p.seed).toBe(42);
    expect(p.kp).toBe(5);
    expect(p.deterministic).toBe(true);
  });

  it('turns deterministic mode on when any one of the three is present', () => {
    expect(parseSceneParams('?seed=3').deterministic).toBe(true);
    expect(parseSceneParams('?kp=0').deterministic).toBe(true);
    expect(parseSceneParams('?t=2026-01-01').deterministic).toBe(true);
  });

  it('reads the moon\'s own time (SKY-3), which also makes the frame deterministic', () => {
    const p = parseSceneParams('?moon=2026-12-24T05:00:00Z');
    expect(p.moonTime?.toISOString()).toBe('2026-12-24T05:00:00.000Z');
    expect(p.time).toBeNull();
    expect(p.deterministic).toBe(true);
    expect(parseSceneParams('?moon=nonsense').moonTime).toBeNull();
    expect(parseSceneParams('').moonTime).toBeNull();
  });

  it('falls back safely on bad values', () => {
    const p = parseSceneParams('?t=not-a-date&seed=-4&kp=abc&quality=ultra');
    expect(p.time).toBeNull();
    expect(p.seed).toBe(DEFAULT_SEED);
    expect(p.kp).toBeNull();
    expect(p.quality).toBeNull();
  });

  it('clamps kp to 0–9', () => {
    expect(parseSceneParams('?kp=12').kp).toBe(9);
    expect(parseSceneParams('?kp=-1').kp).toBe(0);
  });

  it('reads a fixed shooting star (SKY-6), clamped to 0–1, and ignores bad values', () => {
    expect(parseSceneParams('?t=2026-08-12T00:30:00Z&meteor=0.4').meteor).toBe(0.4);
    expect(parseSceneParams('?meteor=3').meteor).toBe(1);
    expect(parseSceneParams('?meteor=abc').meteor).toBeNull();
    expect(parseSceneParams('').meteor).toBeNull();
  });

  it('reads the quality override and the perf readout flag', () => {
    expect(parseSceneParams('?quality=low&perf=1')).toMatchObject({ quality: 'low', perf: true });
  });
});

describe('seeded randomness', () => {
  it('gives the same sequence for the same seed', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(seqA.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('gives different sequences for different seeds and different streams', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
    expect(streamFor(1, 'stars')()).not.toBe(streamFor(1, 'mist')());
    expect(streamFor(1, 'stars')()).toBe(streamFor(1, 'stars')());
  });
});
