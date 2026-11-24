import { describe, expect, it } from 'vitest';
import { afterProbe, initialTier, median, pixelRatio, targetFps } from '../src/scene/quality';

describe('quality tiers', () => {
  it('starts phones at medium (low if weak) and capable laptops at high', () => {
    expect(initialTier({ webgpu: true, shortSide: 390, memory: 8, cores: 8 })).toBe('medium');
    expect(initialTier({ webgpu: false, shortSide: 390, memory: 4, cores: 8 })).toBe('low');
    expect(initialTier({ webgpu: true, shortSide: 900, memory: 16, cores: 12 })).toBe('high');
    expect(initialTier({ webgpu: false, shortSide: 900, cores: 4 })).toBe('medium');
  });

  it('targets 55 fps on laptops and 28 on phones', () => {
    expect(targetFps({ shortSide: 900 })).toBe(55);
    expect(targetFps({ shortSide: 390 })).toBe(28);
  });

  it('steps down one tier when the median frame rate misses the target', () => {
    const slow = Array(60).fill(1 / 40);
    const fast = Array(60).fill(1 / 70);
    expect(afterProbe('high', slow, 55)).toBe('medium');
    expect(afterProbe('medium', slow, 55)).toBe('low');
    expect(afterProbe('low', slow, 55)).toBe('low');
    expect(afterProbe('high', fast, 55)).toBe('high');
  });

  it('uses the median, so a few long frames do not trigger a step down', () => {
    const frames = [...Array(57).fill(1 / 60), 0.2, 0.2, 0.2];
    expect(median(frames)).toBeCloseTo(1 / 60);
    expect(afterProbe('high', frames, 55)).toBe('high');
  });

  it('caps and scales the pixel ratio per tier', () => {
    expect(pixelRatio('high', 3)).toBe(2);
    expect(pixelRatio('medium', 3)).toBeCloseTo(1.125);
    expect(pixelRatio('low', 1)).toBeCloseTo(0.6);
  });
});
