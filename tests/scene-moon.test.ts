/**
 * SKY-3: the moon (src/scene/astro/moon.ts). astronomy-engine is checked against Meeus's worked
 * examples (the moon's place, 47.a; a new moon, 49.a) and two 2026 events, and the topocentric
 * place against the Meeus reference plus the parallax a hillside observer sees.
 */
import {
  Body,
  Equator,
  EquatorFromVector,
  GeoMoon,
  Horizon,
  Illumination,
  MakeTime,
  MoonPhase,
  Observer,
  RotateVector,
  Rotation_EQJ_EQD,
} from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import { SITE, altAz } from '../src/scene/astro/coords';
import { MOON_PHASES, composeMoon, horizonToWorld, moonAt, moonlight, moonShown, phaseName, sunLongitudeJ2000 } from '../src/scene/astro/moon';
import { DEG, angleDiff, gmst, horizontal } from './meeus';

/** The moon's geocentric apparent right ascension and declination (degrees) and distance (km). */
function geocentric(date: Date): { ra: number; dec: number; km: number } {
  const time = MakeTime(date);
  const v = RotateVector(Rotation_EQJ_EQD(time), GeoMoon(time));
  const eq = EquatorFromVector(v);
  return { ra: eq.ra * 15, dec: eq.dec, km: eq.dist * 149_597_870.7 };
}

describe('the moon\'s place and phase against Meeus', () => {
  it('47.a: the moon on 1992 April 12, 0h TD', () => {
    // Apparent α = 134.688470°, δ = +13.768368°, Δ = 368 409.7 km. ΔT was 59 s, so 0h TD is
    // 23:59:01 UT the evening before.
    const m = geocentric(new Date('1992-04-11T23:59:01Z'));
    expect(angleDiff(m.ra, 134.68847)).toBeLessThan(0.01);
    expect(Math.abs(m.dec - 13.768368)).toBeLessThan(0.01);
    expect(Math.abs(m.km - 368_409.7)).toBeLessThan(50);
  });

  it('49.a: the new moon of 1977 February 18, 3h 37m 42s TD', () => {
    // ΔT was 48 s: 3h 36m 54s UT. Elongation 0 means new; the moon moves ~0.5° an hour against it.
    const e = MoonPhase(new Date('1977-02-18T03:36:54Z'));
    expect(Math.min(e, 360 - e)).toBeLessThan(0.05);
  });

  it('names the new moon of the total solar eclipse of 12 August 2026, and the full moon of 24 December 2026', () => {
    const eclipse = moonAt(new Date('2026-08-12T17:46:00Z'));
    expect(eclipse.phase).toBe('new');
    expect(eclipse.illuminated).toBeLessThan(0.005);
    const full = moonAt(new Date('2026-12-24T01:28:00Z'));
    expect(full.phase).toBe('full');
    expect(full.illuminated).toBeGreaterThan(0.99);
  });

  it('is topocentric: lower than the geocentric moon by the parallax, as seen from the site', () => {
    // A high winter full moon, and a low one, over Yr Wyddfa.
    for (const t of ['2026-12-24T00:00:00Z', '2026-12-23T18:00:00Z']) {
      const date = new Date(t);
      const geo = geocentric(date);
      const ref = horizontal(geo.ra, geo.dec, gmst(date) + SITE.longitude, SITE.latitude);
      const m = moonAt(date);
      // Horizontal parallax: the Earth's radius seen from the moon, shrinking with altitude.
      const parallax = Math.asin((6378.14 / geo.km) * Math.cos(ref.alt * DEG)) / DEG;
      expect(Math.abs(ref.alt - m.altitude - parallax), t).toBeLessThan(0.03);
      expect(angleDiff(ref.az, m.azimuth), t).toBeLessThan(0.1);
    }
  });
  it('agrees with astronomy-engine\'s full model through a lunar cycle (the scene uses a slimmer path)', () => {
    // The scene skips Equator/Illumination/MoonPhase (they pull in the planetary tables) and uses
    // Meeus's low-accuracy sun: check it lands where the full model does, every 29 hours for 30 days.
    const obs = new Observer(SITE.latitude, SITE.longitude, SITE.height);
    for (let h = 0; h < 30 * 24; h += 29) {
      const date = new Date(Date.parse('2026-12-01T00:00:00Z') + h * 3_600_000);
      const m = moonAt(date);
      const eq = Equator(Body.Moon, date, obs, true, true);
      const hor = Horizon(date, obs, eq.ra, eq.dec);
      expect(Math.abs(m.altitude - hor.altitude), date.toISOString()).toBeLessThan(0.02);
      expect(angleDiff(m.azimuth, hor.azimuth) * Math.cos(hor.altitude * DEG), date.toISOString()).toBeLessThan(0.02);
      expect(angleDiff(m.elongation, MoonPhase(date)), date.toISOString()).toBeLessThan(0.05);
      expect(Math.abs(m.illuminated - Illumination(Body.Moon, date).phase_fraction), date.toISOString()).toBeLessThan(0.003);
    }
  });

  it('25.a: the sun\'s longitude on 1992 October 13.0 TD (Meeus\'s low-accuracy sun)', () => {
    // True geometric longitude of date 199.90988°; back to J2000 by the general precession
    // (5029.0966″ a century, T = −0.072 789 8) adds 0.1017°.
    expect(angleDiff(sunLongitudeJ2000(new Date('1992-10-12T23:59:01Z')), 199.90988 - 1.396971 * -0.0727898)).toBeLessThan(0.002);
  });
});

describe('the moon in the scene', () => {
  it('names the phase from the elongation, each name centred on its exact phase', () => {
    expect(phaseName(0)).toBe('new');
    expect(phaseName(22)).toBe('new');
    expect(phaseName(23)).toBe('waxing-crescent');
    expect(phaseName(90)).toBe('first-quarter');
    expect(phaseName(180)).toBe('full');
    expect(phaseName(270)).toBe('last-quarter');
    expect(phaseName(340)).toBe('new');
    expect(phaseName(-90)).toBe('last-quarter');
    expect(MOON_PHASES).toHaveLength(8);
  });

  it('turns altitude and bearing into a world direction the sky agrees with', () => {
    for (const [alt, az] of [
      [30, 120],
      [5, 244.5],
      [70, 10],
    ] as const) {
      const back = altAz(horizonToWorld(alt, az));
      expect(back.alt).toBeCloseTo(alt, 6);
      expect(back.az).toBeCloseTo(az, 6);
    }
  });

  it('gives the moon\'s direction and the sun\'s as unit vectors, the disc lit towards the sun', () => {
    const m = moonAt(new Date('2026-12-20T20:00:00Z')); // waxing gibbous, evening
    expect(Math.hypot(...m.direction)).toBeCloseTo(1, 9);
    expect(Math.hypot(...m.sun)).toBeCloseTo(1, 9);
    expect(m.phase).toBe('waxing-gibbous');
    // The angle between the moon and the sun grows with the phase (about 180° minus the phase angle).
    const cos = m.direction[0] * m.sun[0] + m.direction[1] * m.sun[1] + m.direction[2] * m.sun[2];
    expect(Math.acos(cos) / DEG).toBeGreaterThan(110);
  });

  it('stands at the composed spot with its real phase and its lit side where the real sun puts it', () => {
    const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    // The moon's right as seen from the ground: cross(direction, up), as the shader shades it.
    const right = (d: readonly number[]) => {
      const r = [-d[2]!, 0, d[0]!];
      const n = Math.hypot(...r);
      return r.map((x) => x / n);
    };
    for (const t of ['2026-12-15T08:30:00Z', '2026-12-15T21:00:00Z', '2026-12-28T06:00:00Z', '2027-03-22T03:15:00Z']) {
      const real = moonAt(new Date(t));
      const shown = composeMoon(real, 21, 233);
      expect(altAz(shown.direction).alt, t).toBeCloseTo(21, 6);
      expect(altAz(shown.direction).az, t).toBeCloseTo(233, 6);
      expect(Math.hypot(...shown.sun), t).toBeCloseTo(1, 9);
      // Same phase: the moon–sun angle, the lit fraction and the name are unchanged.
      expect(dot(shown.direction, shown.sun), t).toBeCloseTo(dot(real.direction, real.sun), 9);
      expect(shown.illuminated).toBe(real.illuminated);
      expect(shown.phase).toBe(real.phase);
      // Same tilt: the sun sits on the same side of the disc, at the same angle.
      expect(dot(shown.sun, right(shown.direction)), t).toBeCloseTo(dot(real.sun, right(real.direction)), 9);
    }
    // A waxing moon is lit on its west (right, facing the summit) side; a waning one on its east.
    const waxing = composeMoon(moonAt(new Date('2026-12-15T21:00:00Z')), 21, 233);
    const waning = composeMoon(moonAt(new Date('2026-12-28T06:00:00Z')), 21, 233);
    expect(dot(waxing.sun, right(waxing.direction))).toBeGreaterThan(0);
    expect(dot(waning.sun, right(waning.direction))).toBeLessThan(0);
  });

  it('is not drawn within a day or so of new moon', () => {
    expect(moonShown(0)).toBe(0);
    expect(moonShown(0.005)).toBe(0);
    expect(moonShown(0.05)).toBe(1);
    expect(moonShown(moonAt(new Date('2026-08-12T00:30:00Z')).illuminated)).toBe(0); // the hero night
    expect(moonShown(moonAt(new Date('2026-12-15T21:00:00Z')).illuminated)).toBe(1);
  });

  it('lights the night by its lit fraction, fading out as it sets', () => {
    expect(moonlight({ altitude: 40, illuminated: 1 })).toBe(1);
    expect(moonlight({ altitude: 40, illuminated: 0.5 })).toBe(0.5);
    expect(moonlight({ altitude: -2, illuminated: 1 })).toBe(0);
    const low = moonlight({ altitude: 3, illuminated: 1 });
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(1);
  });
});
