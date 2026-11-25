import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Constellation } from '../src/content/schemas';
import { layoutSky, type SkyEntry } from '../src/sky/layout';

const box = (over: Partial<Constellation> = {}): Constellation => ({
  label: 'Research',
  description: 'd',
  anchor: [0.5, 0.5],
  size: [0.2, 0.4],
  hidden: false,
  ...over,
});

const entry = (id: string, date: string, skyPosition: [number, number], constellation = 'research'): SkyEntry => ({
  id,
  title: id,
  constellation,
  kind: 'research',
  status: 'shipped',
  magnitude: 2,
  skyPosition,
  date,
});

describe('sky layout (LU-3)', () => {
  it('places each star inside its constellation box', () => {
    const { stars } = layoutSky({ research: box() }, [entry('a', '2024-01', [0, 0]), entry('b', '2024-02', [1, 1])]);
    expect(stars.map((s) => [s.x, s.y])).toEqual([
      [0.4, 0.3],
      [0.6, 0.7],
    ]);
  });

  it('joins stars in date order unless sky.yaml gives the lines', () => {
    const entries = [entry('late', '2026-01', [0.9, 0.5]), entry('early', '2023-01', [0.1, 0.5]), entry('mid', '2024-06', [0.5, 0.5])];
    expect(layoutSky({ research: box() }, entries).lines.map((l) => [l.from, l.to])).toEqual([
      ['early', 'mid'],
      ['mid', 'late'],
    ]);
    const given = layoutSky({ research: box({ lines: [['late', 'early']] }) }, entries);
    expect(given.lines.map((l) => [l.from, l.to])).toEqual([['late', 'early']]);
  });

  it('fails on a line to a star that does not exist', () => {
    expect(() => layoutSky({ research: box({ lines: [['a', 'typo']] }) }, [entry('a', '2024-01', [0.5, 0.5])])).toThrow(/typo/);
  });

  it('leaves out hidden constellations and constellations with no stars', () => {
    const layout = layoutSky({ research: box(), writing: box({ label: 'Writing', hidden: true }), path: box({ label: 'Path' }) }, [
      entry('a', '2024-01', [0.5, 0.5]),
      entry('w', '2024-01', [0.5, 0.5], 'writing'),
    ]);
    expect(layout.labels.map((l) => l.label)).toEqual(['Research']);
    expect(layout.stars.map((s) => s.id)).toEqual(['a']);
  });

  it('puts the label just above the box', () => {
    const [label] = layoutSky({ research: box() }, [entry('a', '2024-01', [0.5, 0.5])]).labels;
    expect(label?.x).toBe(0.5);
    expect(label?.y).toBeLessThan(0.3);
  });

  it('keeps every star of the real content inside the sky region', () => {
    const sky = parse(readFileSync('src/content/sky.yaml', 'utf8')) as Record<string, Constellation>;
    for (const c of Object.values(sky)) c.hidden ??= false;
    // Every possible skyPosition corner, in every constellation.
    const corners: [number, number][] = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ];
    const entries = Object.keys(sky).flatMap((id) => corners.map((p, i) => entry(`${id}-${i}`, `2024-0${i + 1}`, p, id)));
    for (const s of layoutSky(sky, entries).stars) {
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThanOrEqual(1);
      expect(s.y).toBeGreaterThanOrEqual(0);
      expect(s.y).toBeLessThanOrEqual(1);
    }
  });
});
