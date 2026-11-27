import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { Constellation } from '../src/content/schemas';
import { itemHref, layoutSky, PATH_MAGNITUDE, pathEntries, sectionHref, type PathStop, type SkyEntry } from '../src/sky/layout';

const box = (over: Partial<Constellation> = {}): Constellation => ({
  label: 'Research',
  description: 'd',
  anchor: [0.5, 0.5],
  size: [0.2, 0.4],
  hidden: false,
  ...over,
});

const entry = (id: string, date: string | undefined, skyPosition: [number, number], constellation = 'research'): SkyEntry => ({
  id,
  title: id,
  summary: `${id} summary`,
  href: itemHref(constellation, id),
  constellation,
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

  it('gives every star its item URL and one-line summary (SN-2, SN-3)', () => {
    const [star] = layoutSky({ research: box() }, [entry('a', '2024-01', [0.5, 0.5])]).stars;
    expect(star).toMatchObject({ href: '/research/a', summary: 'a summary' });
  });

  it('keeps every star of the real content inside the sky region', () => {
    const sky = parse(readFileSync('src/content/sky.yaml', 'utf8')) as Record<string, Constellation>;
    // Stand-in stars, so lines given by id in sky.yaml (Hobbies) are left to the date order.
    for (const c of Object.values(sky)) {
      c.hidden ??= false;
      delete c.lines;
    }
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

  it('keeps the visible constellations from overlapping', () => {
    const sky = parse(readFileSync('src/content/sky.yaml', 'utf8')) as Record<string, Constellation>;
    const boxes = Object.entries(sky)
      .filter(([, c]) => !c.hidden)
      .map(([id, c]) => ({ id, x0: c.anchor[0] - c.size[0] / 2, x1: c.anchor[0] + c.size[0] / 2, y0: c.anchor[1] - c.size[1] / 2, y1: c.anchor[1] + c.size[1] / 2 }));
    for (const a of boxes)
      for (const b of boxes) {
        if (a.id >= b.id) continue;
        const overlap = a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
        expect(overlap, `${a.id} overlaps ${b.id}`).toBe(false);
      }
  });
});

describe('Path as its own constellation (SN-7)', () => {
  const stop = (id: string, start: string, minor = false): PathStop => ({ id, organisation: `${id} org`, role: `${id} role`, start, minor });
  const stops = [stop('ucl', '2025-09'), stop('school', '2020-09'), stop('society', '2023-11', true), stop('warwick', '2022-09')];

  it('places the stops left to right by start date, across the whole box', () => {
    const placed = pathEntries(stops);
    expect(placed.map((e) => e.id)).toEqual(['school', 'warwick', 'society', 'ucl']);
    const xs = placed.map((e) => e.skyPosition[0]);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(xs[0]).toBe(0);
    expect(xs.at(-1)).toBe(1);
  });

  it('makes minor stops fainter, and puts every stop in Path with its own URL', () => {
    for (const e of pathEntries(stops)) {
      expect(e.magnitude).toBe(e.id === 'society' ? PATH_MAGNITUDE.minor : PATH_MAGNITUDE.main);
      expect(e).toMatchObject({ constellation: 'path', status: 'shipped', href: `/path/${e.id}` });
      expect(e.title).toBe(`${e.id} org`);
      expect(e.summary).toBe(`${e.id} role`);
    }
    expect(PATH_MAGNITUDE).toEqual({ main: 2, minor: 4 });
  });

  it('joins the stops in date order and is hidden by its flag', () => {
    const path = box({ label: 'Path' });
    expect(layoutSky({ path }, pathEntries(stops)).lines.map((l) => [l.from, l.to])).toEqual([
      ['school', 'warwick'],
      ['warwick', 'society'],
      ['society', 'ucl'],
    ]);
    expect(layoutSky({ path: { ...path, hidden: true } }, pathEntries(stops)).stars).toEqual([]);
  });

  it('places a single stop in the middle', () => {
    expect(pathEntries([stop('only', '2024-01')])[0]?.skyPosition[0]).toBe(0.5);
  });
});

describe('sections (SN-6)', () => {
  it('gives every constellation name its section page URL', () => {
    const { labels } = layoutSky({ research: box(), hobbies: box({ label: 'Hobbies', anchor: [0.2, 0.2] }) }, [
      entry('a', '2024-01', [0.5, 0.5]),
      entry('hiking', undefined, [0.5, 0.5], 'hobbies'),
    ]);
    expect(labels.map((l) => [l.label, l.href])).toEqual([
      ['Research', '/research'],
      ['Hobbies', '/hobbies'],
    ]);
    expect(sectionHref('learning')).toBe('/learning');
  });

  it('gives every constellation name its description, for hover (SN-2)', () => {
    const [label] = layoutSky({ research: box({ description: 'Papers and theses' }) }, [entry('a', '2024-01', [0.5, 0.5])]).labels;
    expect(label?.description).toBe('Papers and theses');
  });

  it('lays out undated stars (hobbies) and joins them by the lines sky.yaml gives', () => {
    const hobbies = box({ label: 'Hobbies', lines: [['hiking', 'running']] });
    const layout = layoutSky({ hobbies }, [entry('running', undefined, [1, 0.5], 'hobbies'), entry('hiking', undefined, [0, 0.5], 'hobbies')]);
    expect(layout.stars.map((s) => s.href)).toEqual(['/hobbies/running', '/hobbies/hiking']);
    expect(layout.lines.map((l) => [l.from, l.to])).toEqual([['hiking', 'running']]);
  });
});
