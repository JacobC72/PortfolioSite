/** SKY-5: the readout's text, and SKY-4: Kp to aurora and the live Kp's start. */
import { describe, expect, it } from 'vitest';
import { auroraFor, KP_FALLBACK } from '../src/scene/aurora';
import { initialKp } from '../src/scene/kp';
import { readoutParts } from '../src/sky/readout';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { siteSchema } from '../src/content/schemas';
import { MOON_PHASES } from '../src/scene/astro/moon';

describe('the readout (SKY-5)', () => {
  const copy = { moon: "tonight's moon: {phase}", kp: 'Kp {kp}', phases: { 'waxing-crescent': 'waxing crescent', full: 'full' } };

  it('names tonight\'s moon and the rounded Kp', () => {
    expect(readoutParts(copy, { moon: { phase: 'waxing-crescent' }, kp: 2.67 })).toEqual({ moon: "tonight's moon: waxing crescent", kp: 'Kp 3' });
  });

  it('leaves out what isn\'t known: the moon before the scene runs, Kp while fetching or when it failed', () => {
    expect(readoutParts(copy, {})).toEqual({ moon: null, kp: null });
    expect(readoutParts(copy, { moon: { phase: 'full' }, kp: null }).kp).toBeNull();
    expect(readoutParts(copy, { moon: { phase: 'not-a-phase' }, kp: 0 })).toEqual({ moon: null, kp: 'Kp 0' });
  });

  it('reads the real copy: every phase has a name in site.yaml', () => {
    const site = siteSchema.parse(parse(readFileSync('src/content/site.yaml', 'utf8')));
    for (const phase of MOON_PHASES) expect(readoutParts(site.sky.readout, { moon: { phase } }).moon).toBeTruthy();
    expect(readoutParts(site.sky.readout, { moon: { phase: 'first-quarter' }, kp: 5 }).moon).toContain(site.sky.readout.phases['first-quarter']);
  });
});

describe('Kp to aurora (SKY-4)', () => {
  it('shows nothing at Kp 0', () => {
    expect(auroraFor(0).gain).toBe(0);
  });

  it('shows curtains at Kp 5, half as bright as at Kp 9 and less tall', () => {
    expect(auroraFor(5).gain).toBeCloseTo(0.5, 5);
    expect(auroraFor(5).reach).toBeLessThan(auroraFor(9).reach);
  });

  it('is tall and at full brightness at Kp 9', () => {
    expect(auroraFor(9).gain).toBe(1);
    expect(auroraFor(9).reach).toBeCloseTo(0.248, 5);
  });

  it('rises steadily with Kp, a faint glow at 3, and copes with bad input', () => {
    let last = -1;
    for (let k = 0; k <= 9; k += 0.5) {
      const g = auroraFor(k).gain;
      expect(g).toBeGreaterThanOrEqual(last);
      last = g;
    }
    expect(auroraFor(2).gain).toBe(0);
    expect(auroraFor(3).gain).toBeGreaterThan(0);
    expect(auroraFor(3).gain).toBeLessThan(0.1);
    expect(auroraFor(12)).toEqual(auroraFor(9));
    expect(auroraFor(Number.NaN)).toEqual(auroraFor(KP_FALLBACK));
  });
});

describe('which Kp the aurora starts at (SKY-4)', () => {
  it('uses ?kp= without fetching; other deterministic links keep the hero Kp; a live visit fetches', () => {
    expect(initialKp({ kp: 7, deterministic: true }, 5, 3)).toEqual({ kp: 7, fetch: false });
    expect(initialKp({ kp: null, deterministic: true }, 5, 3)).toEqual({ kp: 5, fetch: false });
    expect(initialKp({ kp: null, deterministic: false }, 5, 3)).toEqual({ kp: 3, fetch: true });
  });
});
