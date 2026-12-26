/** The figures on the Hobbies pages (BW-1), on made-up totals. */
import { describe, expect, it } from 'vitest';
import { formatKm, hobbyCard, hobbyFigures } from '../src/components/hobby-figures';

const copy = {
  allTime: 'All time',
  asOf: 'As of {month}',
  inYear: '{distance} in {year}',
  featured: 'Featured',
  distance: 'distance',
  longest: 'longest',
  climb: 'climb',
  time: 'time',
  count: { hiking: 'hikes', running: 'runs', swimming: 'swims' },
  trail: { alt: '{title}: {figures}', scale: 'x{scale}', turnLeft: 'l', turnRight: 'r' },
};
const t = (count: number, distanceKm: number, climbM: number) => ({ count, distanceKm, longestKm: 9.5, climbM, hours: 8.2 });
const stats = {
  asOf: '2026-12',
  hobbies: { hiking: t(7, 1234.5, 4825), running: t(3, 20, 100), swimming: t(12, 10.8, 0) },
  years: {
    // Out of order: the newest year is found, not assumed last.
    '2026': { hiking: t(5, 80.7, 3616), swimming: t(12, 10.8, 0) },
    '2024': { hiking: t(2, 1153.8, 1209), running: t(3, 20, 100) },
  },
};

describe('hobby figures (BW-1)', () => {
  it('shows all time, then the newest year on its own', () => {
    const [all, year, ...rest] = hobbyFigures(copy, stats, 'hiking');
    expect(rest).toEqual([]);
    expect(all).toEqual({
      title: 'All time',
      metrics: [
        { label: 'hikes', value: '7' },
        { label: 'distance', value: '1,235 km' },
        { label: 'longest', value: '9.5 km' },
        { label: 'climb', value: '4,825 m' },
      ],
    });
    expect(year?.title).toBe('2026');
    expect(year?.metrics[1]).toEqual({ label: 'distance', value: '80.7 km' });
  });

  it('shows one group when both would be the same, and time instead of climb in a pool', () => {
    const groups = hobbyFigures(copy, stats, 'swimming');
    expect(groups.map((g) => g.title)).toEqual(['2026']);
    expect(groups[0]?.metrics.at(-1)).toEqual({ label: 'time', value: '8 h' });
  });

  it('shows all time alone for a hobby with nothing in the newest year', () => {
    expect(hobbyFigures(copy, stats, 'running').map((g) => g.title)).toEqual(['All time']);
  });

  it('has nothing for a hobby without stats (Spanish)', () => {
    expect(hobbyFigures(copy, stats, 'spanish')).toEqual([]);
    expect(hobbyCard(copy, stats, 'spanish')).toEqual({});
  });

  it("puts the all-time distance and count on a card, with the year's distance when it differs", () => {
    expect(hobbyCard(copy, stats, 'hiking')).toEqual({ figure: { value: '1,235 km', label: '7 hikes' }, note: '80.7 km in 2026' });
    expect(hobbyCard(copy, stats, 'swimming')).toEqual({ figure: { value: '10.8 km', label: '12 swims' } });
    expect(hobbyCard(copy, stats, 'running').note).toBeUndefined();
  });

  it('keeps a tenth of a kilometre under 100', () => {
    expect([formatKm(20), formatKm(99.94), formatKm(108.7)]).toEqual(['20.0 km', '99.9 km', '109 km']);
  });
});
