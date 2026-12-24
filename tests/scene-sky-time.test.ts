/**
 * SKY-1: the sky. Which moment the stars show (src/scene/sky-time.ts), and the scene's sky
 * matrices (src/scene/astro/coords.ts, astronomy-engine) against an independent reference.
 *
 * The reference: J. Meeus, *Astronomical Algorithms* (2nd ed., 1998), implemented in tests/meeus.ts
 * from the book's formulas: rigorous precession (21.2–21.4), mean sidereal time (12.4) and the horizontal
 * transform (13.5–13.6). Each is first checked against the book's worked example, then used to
 * place real stars over Yr Wyddfa, where the scene must agree within 0.2°. (Nutation, aberration and
 * proper motion are left out of the reference; together they move these stars by under 0.02°.)
 */
import { describe, expect, it } from 'vitest';
import { SITE, altAz, apply, eqjToWorld, multiply, radec, transpose } from '../src/scene/astro/coords';
import { LOOK } from '../src/scene/look';
import { MOON_STEP_MS, moonTime, skyTime } from '../src/scene/sky-time';
import { DEG, angleDiff, dms, gmst, hms, horizontal, jd, precess } from './meeus';

/** The reference: where a J2000 star stands over the site at a moment. */
function reference(ra: number, dec: number, date: Date): { alt: number; az: number } {
  const p = precess(ra, dec, (jd(date) - 2_451_545) / 36_525);
  return horizontal(p.ra, p.dec, gmst(date) + SITE.longitude, SITE.latitude);
}

/** The scene: the same star through eqjToWorld. */
function scene(ra: number, dec: number, date: Date): { alt: number; az: number } {
  return altAz(apply(eqjToWorld(date), radec(ra * DEG, dec * DEG)));
}

describe('the reference reproduces Meeus\'s worked examples', () => {
  it('12.b: mean sidereal time, 1987 April 10, 19:21 UT', () => {
    // 8h 34m 57.0896s.
    expect(gmst(new Date('1987-04-10T19:21:00Z'))).toBeCloseTo(hms(8, 34, 57.0896), 4);
  });

  it('21.b: θ Persei precessed from J2000 to 2028 November 13.19', () => {
    // After proper motion: α0 = 2h 44m 12.975s, δ0 = +49° 13′ 39.90″; T = 0.288670500.
    const p = precess(hms(2, 44, 12.975), dms(49, 13, 39.9), 0.2886705);
    expect(p.ra).toBeCloseTo(hms(2, 46, 11.331), 4);
    expect(p.dec).toBeCloseTo(dms(49, 20, 54.54), 4);
  });

  it('13.b: Venus from Washington, 1987 April 10, 19:21 UT', () => {
    // Apparent α = 23h 09m 16.641s, δ = −6° 43′ 11.61″, apparent sidereal time 8h 34m 56.853s,
    // φ = 38° 55′ 17″ N, L = 77° 03′ 56″ W → h = 15.1249°, A = 68.0337° from the south.
    const lst = hms(8, 34, 56.853) - dms(77, 3, 56);
    const { alt, az } = horizontal(hms(23, 9, 16.641), dms(-6, 43, 11.61), lst, dms(38, 55, 17));
    expect(alt).toBeCloseTo(15.1249, 3);
    expect(az).toBeCloseTo(68.0337 + 180, 3);
  });
});

describe('the scene\'s sky against the reference (SKY-1)', () => {
  // J2000 positions (Hipparcos): Vega, Betelgeuse, Polaris.
  const stars = {
    vega: [hms(18, 36, 56.336), dms(38, 47, 1.28)],
    betelgeuse: [hms(5, 55, 10.305), dms(7, 24, 25.43)],
    polaris: [hms(2, 31, 49.09), dms(89, 15, 50.8)],
  } as const;
  const moments = ['2026-12-14T22:00:00Z', '2026-08-12T00:30:00Z', '2027-03-20T04:15:00Z'].map((t) => new Date(t));

  for (const [name, [ra, dec]] of Object.entries(stars)) {
    it(`places ${name} within 0.2° of the reference`, () => {
      for (const date of moments) {
        const want = reference(ra, dec, date);
        const got = scene(ra, dec, date);
        expect(Math.abs(got.alt - want.alt), `${name} altitude at ${date.toISOString()}`).toBeLessThan(0.2);
        // Azimuth is undefined at the zenith; these stars never get within 10° of it here.
        expect(angleDiff(got.az, want.az), `${name} azimuth at ${date.toISOString()}`).toBeLessThan(0.2);
      }
    });
  }

  it('keeps Polaris at the site\'s latitude, within its 0.74° circle round the pole', () => {
    for (const date of moments) {
      const { alt } = scene(...stars.polaris, date);
      expect(Math.abs(alt - SITE.latitude)).toBeLessThan(0.8);
    }
  });

  it('turns the sky 15.04° an hour (one turn per sidereal day)', () => {
    const t = new Date('2026-12-14T22:00:00Z');
    const a = eqjToWorld(t);
    const b = eqjToWorld(new Date(t.getTime() + 3_600_000));
    // The rotation from one hour to the next, and its angle.
    const r = multiply(b, transpose(a));
    const angle = Math.acos((r[0][0] + r[1][1] + r[2][2] - 1) / 2) / DEG;
    expect(angle).toBeCloseTo(15.0411, 3);
  });
});

describe('which moment the stars show', () => {
  const hero = LOOK.heroTime;

  it('is ?t= when given (SKY-7), whatever else is set', () => {
    const fixed = new Date('2026-01-01T00:00:00Z');
    expect(skyTime(fixed, hero, hero)).toBe(fixed);
    expect(skyTime(fixed, '2025-05-05T00:00:00Z', hero)).toBe(fixed);
  });

  it('is the hero night otherwise, not the live time', () => {
    expect(skyTime(null, hero, hero).toISOString()).toBe(new Date(hero).toISOString());
  });

  it('leaves the moon real: ?moon=, then ?t=, then the clock in 10-second steps', () => {
    const moon = new Date('2026-12-24T05:00:00Z');
    const fixed = new Date('2026-01-01T00:00:00Z');
    const now = Date.parse('2026-12-14T21:43:27.512Z');
    expect(moonTime(moon, fixed, now)).toBe(moon);
    expect(moonTime(null, fixed, now)).toBe(fixed);
    expect(moonTime(null, null, now).toISOString()).toBe('2026-12-14T21:43:20.000Z');
    expect(moonTime(null, null, now + MOON_STEP_MS).toISOString()).toBe('2026-12-14T21:43:30.000Z');
  });

  it('follows a time typed into the tuning panel, but not a half-typed one', () => {
    expect(skyTime(null, '2026-03-01T23:00:00Z', hero).toISOString()).toBe('2026-03-01T23:00:00.000Z');
    expect(skyTime(null, '2026-03-0', hero).toISOString()).toBe(new Date(hero).toISOString());
  });
});
