/** The hobbies import (BW-1), on made-up tracks: no real activity is in this file. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gzipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { project, tileOf, toGrid } from '../scripts/data/activities/grid.mjs';
import { readFit, readGpx, readTcx, readTrack } from '../scripts/data/activities/read.mjs';
import { parseCsv, readActivities, readList, shortlist, totals } from '../scripts/data/activities/totals.mjs';
import { clipEnds, PRIVATE_RADIUS, simplify, toTrail, trailProblems, trim, zoneFor } from '../scripts/data/activities/trail.mjs';

const GPX = `<gpx><trk><name>Made up</name><trkseg>
<trkpt lat="53.07" lon="-4.08"><ele>900.4</ele><time>2026-01-01T09:00:00Z</time><extensions><hr>150</hr></extensions></trkpt>
<trkpt lon="-4.07" lat="53.08"/>
<trkpt lat="0" lon="0"><ele>1</ele></trkpt></trkseg></trk></gpx>`;

/** A FIT file: a definition for `record` (position, altitude, heart rate), then its messages. */
function fit(little: boolean, points: [number, number, number][]): Uint8Array {
  const semi = (deg: number) => Math.round((deg * 2 ** 31) / 180);
  const def = [0x60, 0, little ? 0 : 1, ...(little ? [20, 0] : [0, 20]), 4, 0, 4, 0x85, 1, 4, 0x85, 2, 2, 0x84, 3, 1, 2, 1, 0, 2, 0];
  const size = 1 + 4 + 4 + 2 + 1 + 2;
  const bytes = new Uint8Array(12 + def.length + points.length * size + 2);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, 12);
  view.setUint32(4, def.length + points.length * size, true);
  bytes.set(strToU8('.FIT'), 8);
  bytes.set(def, 12);
  points.forEach(([lat, lon, h], i) => {
    const at = 12 + def.length + i * size;
    view.setInt32(at + 1, Number.isNaN(lat) ? 0x7fffffff : semi(lat), little);
    view.setInt32(at + 5, Number.isNaN(lon) ? 0x7fffffff : semi(lon), little);
    view.setUint16(at + 9, (h + 500) * 5, little);
    view.setUint8(at + 11, 150);
  });
  return bytes;
}

describe('reading tracks', () => {
  it('takes only position and height from GPX, and drops the empty fix at 0, 0', () => {
    expect(readGpx(GPX)).toEqual([
      { lat: 53.07, lon: -4.08, height: 900.4 },
      { lat: 53.08, lon: -4.07, height: null },
    ]);
  });

  it('reads TCX, skipping points with no position', () => {
    const xml = `<Trackpoint><Time>x</Time></Trackpoint><Trackpoint><Position><LatitudeDegrees>53.07</LatitudeDegrees>
      <LongitudeDegrees>-4.08</LongitudeDegrees></Position><AltitudeMeters>12</AltitudeMeters></Trackpoint>`;
    expect(readTcx(xml)).toEqual([{ lat: 53.07, lon: -4.08, height: 12 }]);
  });

  it.each([true, false])('reads FIT records past other and developer fields (little-endian: %s)', (little) => {
    const got = readFit(fit(little, [[53.07, -4.08, 900], [Number.NaN, Number.NaN, 5], [-33.5, 151.2, -3]]));
    expect(got).toHaveLength(2);
    expect(got[0]?.lat).toBeCloseTo(53.07, 6);
    expect(got[0]?.lon).toBeCloseTo(-4.08, 6);
    expect(got[0]?.height).toBe(900);
    expect(got[1]?.lat).toBeCloseTo(-33.5, 6);
  });

  it('reads by file name, gzipped or not, and refuses what it does not know', () => {
    expect(readTrack('activities/1.gpx.gz', gzipSync(strToU8(GPX)))).toHaveLength(2);
    expect(readTrack('activities/1.fit', fit(true, [[53, -4, 0]]))).toHaveLength(1);
    expect(() => readTrack('1.kml', strToU8(GPX))).toThrow(/Unknown track type/);
    expect(() => readFit(strToU8('this is not a fit file'))).toThrow(/Not a FIT file/);
    expect(() => readFit(fit(true, [[53, -4, 0]]).subarray(0, 30))).toThrow(/cut short/);
  });
});

describe('the OS grid', () => {
  it("matches Ordnance Survey's worked example for the projection", () => {
    const { east, north } = project(52 + 39 / 60 + 27.2531 / 3600, 1 + 43 / 60 + 4.5177 / 3600);
    expect(east).toBeCloseTo(651409.903, 1);
    expect(north).toBeCloseTo(313177.27, 1);
  });

  it("puts the camera's published coordinates at its grid reference (SH 620 548)", () => {
    // The readout's figures are rounded to 0.001 degrees: about 70 m.
    const { east, north } = toGrid(53.073, -4.061);
    expect(Math.hypot(east - 262000, north - 354850)).toBeLessThan(90);
  });

  it('names 10 km tiles', () => {
    expect(tileOf(262000, 354850)).toBe('sh65');
    expect(tileOf(530000, 180000)).toBe('tq38');
    expect(tileOf(325000, 673000)).toBe('nt27');
    expect(tileOf(-5, 100)).toBeNull();
  });
});

/** A straight walk east, a point every 50 m. */
const walk = (n: number) => Array.from({ length: n }, (_, i) => ({ east: 260000 + i * 50, north: 354000, height: 100 }));

describe('privacy', () => {
  const home = { lat: 53.07, lon: -4.08 };
  const at = toGrid(home.lat, home.lon);

  it('hides everything within 500 m of a private place, whatever the salt', () => {
    for (let i = 0; i < 200; i++) {
      const z = zoneFor(home, `salt ${i}`);
      const off = Math.hypot(z.east - at.east, z.north - at.north);
      expect(off).toBeGreaterThan(50);
      expect(z.radius - off).toBeGreaterThanOrEqual(PRIVATE_RADIUS);
    }
    expect(() => zoneFor(home, '')).toThrow(/salt/);
  });

  it('breaks the trail at a private place in the middle, not only at the ends', () => {
    const parts = trim(walk(101), [{ east: 262500, north: 354000, radius: 750 }]);
    expect(parts).toHaveLength(2);
    expect(Math.max(...(parts[0] ?? []).map((p) => p.east))).toBeLessThan(261750);
    expect(Math.min(...(parts[1] ?? []).map((p) => p.east))).toBeGreaterThan(263250);
  });

  it('publishes no point near the place, end to end, and nothing but four numbers a point', () => {
    const track = Array.from({ length: 400 }, (_, i) => ({ lat: 53.07 + i * 0.0001, lon: -4.08, height: 100, time: 'x', hr: 150 }));
    const trail = toTrail(track, [zoneFor(home, 'salt')]);
    expect(trailProblems(trail)).toEqual([]);
    for (const [east = 0, north = 0] of trail.segments.flat() as number[][]) {
      expect(Math.hypot(east - at.east, north - at.north)).toBeGreaterThan(PRIVATE_RADIUS - 1);
    }
    expect(() => toTrail(track.slice(0, 10), [zoneFor(home, 'salt')])).toThrow(/Nothing of this track/);
  });

  it('cuts a length of route off each end', () => {
    const line = Array.from({ length: 101 }, (_, i) => ({ east: i * 10, north: 0, height: 0 }));
    const kept = clipEnds(line, 200);
    expect([kept[0]?.east, kept.at(-1)?.east]).toEqual([200, 800]);
    // The order stays, and a route with nothing left is refused.
    expect(kept.map((p) => p.east)).toEqual([...kept.map((p) => p.east)].sort((a, b) => a - b));
    const short = Array.from({ length: 30 }, (_, i) => ({ lat: 53.07 + i * 0.0001, lon: -4.08, height: 100 }));
    expect(() => toTrail(short, [], { clip: 200 })).toThrow();
  });

  it('refuses a trail with a time, a heart rate or any other field', () => {
    const good = { segments: [[[260000, 354000, 100, 0], [260050, 354000, null, 50]]] };
    expect(trailProblems(good)).toEqual([]);
    expect(trailProblems({ ...good, time: '2026-01-01T09:00:00Z' })).toEqual(['unexpected field "time"']);
    expect(trailProblems({ segments: [[[260000, 354000, 100, 0, 150]]] })).toHaveLength(1);
    expect(trailProblems({ segments: [[{ east: 260000, hr: 150 }]] })).toHaveLength(1);
    expect(trailProblems({ segments: [[[260000, 354000, 100, 1767258000]], [[260000, 354000, 100, 0]]] })).toEqual(['distance goes backwards']);
  });

  it('every committed trail may be published', () => {
    const files = existsSync('src/trails/routes') ? readdirSync('src/trails/routes').filter((f) => f.endsWith('.json')) : [];
    for (const f of files) expect(trailProblems(JSON.parse(readFileSync(`src/trails/routes/${f}`, 'utf8'))), f).toEqual([]);
  });
});

describe('simplifying', () => {
  it('drops points on a straight line and keeps corners', () => {
    const corner = [...walk(21), { east: 261000, north: 355000, height: 5 }];
    expect(simplify(corner, 5).map((p) => [p.east, p.north])).toEqual([[260000, 354000], [261000, 354000], [261000, 355000]]);
  });

  it('keeps the shape of a loop that ends where it starts', () => {
    const loop = Array.from({ length: 101 }, (_, i) => ({
      east: 260000 + 1000 * Math.cos((i * Math.PI) / 50),
      north: 354000 + 1000 * Math.sin((i * Math.PI) / 50),
      height: null,
    }));
    expect(simplify(loop, 5).length).toBeGreaterThan(20);
  });
});

describe("Strava's activities.csv", () => {
  const HEAD = 'Activity ID,Activity Date,Activity Name,Activity Type,Distance,Filename,Moving Time,Distance,Elevation Gain';
  const CSV = [
    HEAD,
    '1,"Jan 5, 2026, 9:01:02 AM","Up, ""the"" hill\nand down",Hike,12.3,activities/1.gpx,18000,12345.6,900.4',
    '2,"Mar 31, 2026, 11:59:59 PM",City 10K,Run,10,activities/2.fit.gz,3000,10000,50',
    '3,"Feb 1, 2026, 7:00:00 AM",Lengths,Swim,"1,500",,1800,1500,',
    '4,"Feb 2, 2026, 7:00:00 AM",To the shop,Walk,1,activities/4.gpx,600,1000,5',
    '5,"Feb 3, 2026, 7:00:00 AM",Woods,Trail Run,5,activities/5.gpx,1800,5000,150',
    '',
  ].join('\r\n');

  it('parses quotes, commas and line breaks inside a field', () => {
    expect(parseCsv('a,"b, ""c""\nd"\r\n1,2')).toEqual([['a', 'b, "c"\nd'], ['1', '2']]);
  });

  it('adds up each hobby in metres from the second Distance column, and reports the rest', () => {
    const t = totals(readActivities(CSV));
    expect(t.asOf).toBe('2026-03');
    expect(t.hobbies).toEqual({
      hiking: { count: 1, distanceKm: 12.3, longestKm: 12.3, climbM: 900, hours: 5 },
      running: { count: 2, distanceKm: 15, longestKm: 10, climbM: 200, hours: 1.3 },
      swimming: { count: 1, distanceKm: 1.5, longestKm: 1.5, climbM: 0, hours: 0.5 },
    });
    expect(t.leftOut).toEqual({ Walk: 1 });
  });

  it('adds up each year on its own', () => {
    const list = readList('R 2025-12-31 30:00 5.01 20\nR 2026-01-01 1:00:00 10.00 30\nH 2026-02-01 2:00:00 8.5 400\nX 2024-02-01 10:00 1 5\n');
    const t = totals(list);
    expect(Object.keys(t.years)).toEqual(['2025', '2026']);
    expect(t.years['2025']).toEqual({ running: { count: 1, distanceKm: 5, longestKm: 5, climbM: 20, hours: 0.5 } });
    expect(t.years['2026']?.running).toEqual({ count: 1, distanceKm: 10, longestKm: 10, climbM: 30, hours: 1 });
    expect(t.hobbies.running?.count).toBe(2);
    expect(t.leftOut).toEqual({ 'left out in the list': 1 });
    expect(() => readList('R 2026-01-01 1:00:00 10km 30')).toThrow(/Can't read this line/);
  });

  it('stops, rather than guesses, when the file is not as expected', () => {
    expect(() => readActivities('Activity ID,Distance\n1,2')).toThrow(/two Distance columns/);
    expect(() => readActivities(CSV.replace('Elevation Gain', 'Climb'))).toThrow(/no "Elevation Gain" column/);
    expect(() => readActivities(CSV.replace('12345.6', '12 km'))).toThrow(/activity 1 has "12 km"/);
  });

  it('shortlists only activities with a track, and marks likely races', () => {
    const list = shortlist(readActivities(CSV));
    expect(list.map((a) => a.id)).toEqual(['1', '2', '5']);
    expect(list.find((a) => a.id === '2')?.race).toBe(true);
  });
});
