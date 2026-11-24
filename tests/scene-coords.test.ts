import { describe, expect, it } from 'vitest';
import { EQJ_TO_GAL, SITE, altAz, apply, eqjToWorld, galToUv, radec, transpose, worldToGal } from '../src/scene/astro/coords';

const deg = Math.PI / 180;
const date = new Date('2026-11-24T21:00:00Z');

describe('sky coordinates', () => {
  it('puts Polaris at the site latitude, due north', () => {
    // Polaris: RA 2h 31m 49s, Dec +89° 15′ 51″ (J2000).
    const polaris = radec((2 + 31 / 60 + 49 / 3600) * 15 * deg, (89 + 15 / 60 + 51 / 3600) * deg);
    const { alt, az } = altAz(apply(eqjToWorld(date), polaris));
    expect(alt).toBeGreaterThan(SITE.latitude - 1);
    expect(alt).toBeLessThan(SITE.latitude + 1);
    expect(Math.min(az, 360 - az)).toBeLessThan(2);
  });

  it('maps the galactic centre (Sgr A*) to galactic longitude 0, latitude 0', () => {
    const sgrA = radec(266.4168 * deg, -29.0078 * deg);
    const g = apply(EQJ_TO_GAL, sgrA);
    expect(g[0]).toBeCloseTo(1, 3);
    expect(galToUv(g)[0]).toBeCloseTo(0.5, 3);
    expect(galToUv(g)[1]).toBeCloseTo(0.5, 3);
  });

  it('round-trips a world direction through the galactic frame', () => {
    const up: [number, number, number] = [0, 1, 0];
    const g = apply(worldToGal(date), up);
    expect(Math.hypot(...g)).toBeCloseTo(1, 6);
    const back = apply(eqjToWorld(date), apply(transpose(EQJ_TO_GAL), g));
    expect(back[1]).toBeCloseTo(1, 4);
  });

  it('places the Large Magellanic Cloud where the Gaia map shows it', () => {
    // LMC: l = 280.5°, b = −32.9° → right of centre and below the plane.
    const l = 280.5 * deg;
    const b = -32.9 * deg;
    const [u, v] = galToUv([Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]);
    expect(u).toBeCloseTo(0.72, 2);
    expect(v).toBeCloseTo(0.32, 2);
  });
});
