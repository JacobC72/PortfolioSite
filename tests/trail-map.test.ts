import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAP_HEIGHT, MAP_WIDTH, mapRoute, type MapFrame, type Trail } from '../src/trails/map';
import maps from '../src/trails/maps.json';

describe('a route over its flat map (BW-2)', () => {
  const frame: MapFrame = { west: 1000, north: 5000, metres: 1600 }; // one unit a metre

  it('puts east to the right and north at the top', () => {
    const r = mapRoute({ segments: [[[1100, 4900, 10, 0], [1300, 4500, 10, 447]]] }, frame);
    expect(r.start).toEqual([100, 100]);
    expect(r.end).toEqual([300, 500]);
    expect(r.parts[0]?.d).toBe('M100.0 100.0L300.0 500.0');
  });

  it('draws broken routes one part after another, by length', () => {
    const r = mapRoute({ segments: [[[1000, 5000, 0, 0], [1300, 5000, 0, 300]], [[1400, 5000, 0, 300], [1500, 5000, 0, 400]]] }, frame);
    expect(r.parts.map((p) => [p.from, p.share])).toEqual([[0, 0.75], [0.75, 0.25]]);
  });

  it('leaves out points too close to see, but never the last', () => {
    const r = mapRoute({ segments: [[[1000, 5000, 0, 0], [1000.2, 5000, 0, 0], [1010, 5000, 0, 10], [1010.3, 5000, 0, 10]]] }, frame);
    expect(r.parts[0]?.d).toBe('M0.0 0.0L10.0 0.0L10.3 0.0');
  });

  it.each(Object.entries(maps))('%s: both pictures exist and hold the whole route', (name, f) => {
    for (const time of ['day', 'night']) expect(existsSync(`public/trails/${name}-${time}.webp`)).toBe(true);
    const trail = JSON.parse(readFileSync(`src/trails/routes/${name}.json`, 'utf8')) as Trail;
    const all = mapRoute(trail, f).parts.flatMap((p) => p.d.slice(1).split('L').map((q) => q.split(' ').map(Number)));
    const [x, y] = [all.map((p) => p[0] ?? -1), all.map((p) => p[1] ?? -1)];
    expect(Math.min(...x, ...y)).toBeGreaterThan(40);
    expect(Math.max(...x)).toBeLessThan(MAP_WIDTH - 40);
    expect(Math.max(...y)).toBeLessThan(MAP_HEIGHT - 40);
  });
});
