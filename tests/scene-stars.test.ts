import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EQJ_TO_GAL, apply } from '../src/scene/astro/coords';
import { decodeStars, faintStars, starColour } from '../src/scene/data/stars';

const buf = readFileSync('public/scene/stars.bin');
const stars = decodeStars(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

describe('star catalogue (stars.bin)', () => {
  it('holds the Bright Star Catalogue, brightest first', () => {
    expect(stars.length).toBeGreaterThan(9000);
    expect(stars[0]?.mag).toBeCloseTo(-1.5, 1); // Sirius
    expect(stars.every((s, i) => i === 0 || s.mag >= (stars[i - 1]?.mag ?? -Infinity))).toBe(true);
  });

  it('puts Sirius at RA 6h 45m, Dec −16.7°', () => {
    const [x, y, z] = stars[0]?.dir ?? [0, 0, 0];
    const ra = ((Math.atan2(y, x) * 12) / Math.PI + 24) % 24;
    expect(ra).toBeCloseTo(6.75, 1);
    expect((Math.asin(z) * 180) / Math.PI).toBeCloseTo(-16.7, 1);
  });
});

describe('faint stars', () => {
  it('are the same for the same seed and differ for another', () => {
    expect(faintStars(100, 7)).toEqual(faintStars(100, 7));
    expect(faintStars(100, 7)).not.toEqual(faintStars(100, 8));
  });

  it('crowd the galactic plane', () => {
    const near = faintStars(5000, 1).filter((s) => Math.abs(apply(EQJ_TO_GAL, s.dir)[2]) < Math.sin((20 * Math.PI) / 180));
    // An even spread would put 34% within 20° of the plane.
    expect(near.length / 5000).toBeGreaterThan(0.6);
  });
});

describe('star colour', () => {
  it('runs from blue-white to orange as B−V rises', () => {
    const hot = starColour(-0.2);
    const cool = starColour(1.5);
    expect(hot[2]).toBeGreaterThan(hot[0]);
    expect(cool[0]).toBeGreaterThan(cool[2]);
  });
});
