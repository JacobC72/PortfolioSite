import { describe, expect, it } from 'vitest';
import { clamp1, damp } from '../src/landing/parallax';

describe('parallax (LS-5)', () => {
  it('limits offsets to −1 … 1', () => {
    expect(clamp1(3)).toBe(1);
    expect(clamp1(-3)).toBe(-1);
    expect(clamp1(0.4)).toBe(0.4);
  });

  it('follows smoothly, never overshooting', () => {
    let v = 0;
    const trail: number[] = [];
    for (let i = 0; i < 120; i++) trail.push((v = damp(v, 1, 1 / 60)));
    expect(trail.every((x, i) => x <= 1 && (i === 0 || x >= (trail[i - 1] ?? 0)))).toBe(true);
    // Most of the way there in about a second, but not instantly.
    expect(trail[5]).toBeLessThan(0.3);
    expect(trail[59]).toBeGreaterThan(0.9);
  });
});
