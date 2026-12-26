// Turns a raw track into the trail that is published (BW-1): on the OS grid, with every point near
// a private place dropped, simplified, and holding nothing but position, height and distance.
import { createHmac } from 'node:crypto';
import { toGrid } from './grid.mjs';

/** No published point is nearer than this to a private place, metres. */
export const PRIVATE_RADIUS = 500;
/** How far the hidden circle's centre is moved from the place, at most. */
const MAX_OFFSET = 250;

/** @typedef {{ east: number, north: number, height: number | null }} GridPoint */
/** @typedef {{ east: number, north: number, radius: number }} Zone */

/**
 * The circle hidden around a private place. Its centre is off the place itself, by an amount only
 * the local salt gives, so the gaps in several trails can't be used to find the middle. It is
 * large enough that everything within PRIVATE_RADIUS of the real place is still inside.
 * @param {{ lat: number, lon: number }} place @param {string} salt @returns {Zone}
 */
export function zoneFor(place, salt) {
  if (!salt) throw new Error('A salt is needed to hide private places');
  const { east, north } = toGrid(place.lat, place.lon);
  const h = createHmac('sha256', salt).update(`${place.lat},${place.lon}`).digest();
  const angle = (h.readUInt32LE(0) / 2 ** 32) * 2 * Math.PI;
  const off = MAX_OFFSET * (0.4 + 0.6 * (h.readUInt32LE(4) / 2 ** 32));
  return { east: east + off * Math.cos(angle), north: north + off * Math.sin(angle), radius: PRIVATE_RADIUS + MAX_OFFSET };
}

/**
 * Drops every point inside a zone, wherever it falls; the trail breaks there, so no line crosses.
 * @param {GridPoint[]} points @param {Zone[]} zones @returns {GridPoint[][]}
 */
export function trim(points, zones) {
  /** @type {GridPoint[][]} */
  const segments = [];
  /** @type {GridPoint[]} */
  let current = [];
  for (const p of points) {
    if (zones.some((z) => Math.hypot(p.east - z.east, p.north - z.north) <= z.radius)) {
      if (current.length > 1) segments.push(current);
      current = [];
    } else current.push(p);
  }
  if (current.length > 1) segments.push(current);
  return segments;
}

/**
 * Drops the first and last `metres` of the route, measured along it, as Strava's map does.
 * @param {GridPoint[]} points @param {number} metres @returns {GridPoint[]}
 */
export function clipEnds(points, metres) {
  /** @param {GridPoint[]} list */
  const after = (list) => {
    let along = 0;
    const at = list.findIndex((p, i) => {
      const before = list[i - 1];
      if (before) along += Math.hypot(p.east - before.east, p.north - before.north);
      return along >= metres;
    });
    return at < 0 ? [] : list.slice(at);
  };
  return after(after(points).reverse()).reverse();
}

/** Douglas–Peucker on the map: no dropped point was further than `tolerance` metres from the line.
 * @param {GridPoint[]} points @param {number} tolerance @returns {GridPoint[]} */
export function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  for (let range = stack.pop(); range; range = stack.pop()) {
    const [from = 0, to = 0] = range;
    const a = /** @type {GridPoint} */ (points[from]);
    const b = /** @type {GridPoint} */ (points[to]);
    const dx = b.east - a.east;
    const dy = b.north - a.north;
    const len2 = dx * dx + dy * dy;
    let worst = tolerance;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const p = /** @type {GridPoint} */ (points[i]);
      // Distance to the segment, not the endless line: a loop's ends can be the same point.
      const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.east - a.east) * dx + (p.north - a.north) * dy) / len2));
      const d = Math.hypot(p.east - a.east - t * dx, p.north - a.north - t * dy);
      if (d > worst) [worst, at] = [d, i];
    }
    if (at > 0) {
      keep[at] = 1;
      stack.push([from, at], [at, to]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * The published trail: segments of [east, north, height, distance so far], whole metres.
 * @param {{ lat: number, lon: number, height: number | null }[]} track @param {Zone[]} zones
 * @param {{ tolerance?: number, maxPoints?: number, clip?: number }} [options] `clip`: metres cut off each end
 */
export function toTrail(track, zones, { tolerance = 5, maxPoints = 2000, clip = 0 } = {}) {
  const grid = track.map((p) => ({ ...toGrid(p.lat, p.lon), height: p.height }));
  const trimmed = trim(clip > 0 ? clipEnds(grid, clip) : grid, zones);
  if (trimmed.length === 0) throw new Error('Nothing of this track is left outside the private places');
  let segments = trimmed.map((s) => simplify(s, tolerance));
  for (let t = tolerance * 1.5; segments.reduce((n, s) => n + s.length, 0) > maxPoints && t < 200; t *= 1.5) {
    segments = trimmed.map((s) => simplify(s, t));
  }
  let distance = 0;
  return {
    segments: segments.map((s) =>
      s.map((p, i) => {
        const before = s[i - 1];
        if (before) distance += Math.hypot(p.east - before.east, p.north - before.north);
        return [Math.round(p.east), Math.round(p.north), p.height === null ? null : Math.round(p.height), Math.round(distance)];
      }),
    ),
  };
}

/**
 * What is wrong with a trail file, as sentences; none if it may be published. Anything beyond the
 * four known numbers (a time, a heart rate, a name) is refused.
 * @param {unknown} trail @returns {string[]}
 */
export function trailProblems(trail) {
  if (typeof trail !== 'object' || trail === null || Array.isArray(trail)) return ['not an object'];
  const problems = Object.keys(trail)
    .filter((k) => k !== 'segments')
    .map((k) => `unexpected field "${k}"`);
  const segments = /** @type {{ segments?: unknown }} */ (trail).segments;
  if (!Array.isArray(segments) || segments.length === 0) return [...problems, 'no segments'];
  let last = 0;
  for (const p of segments.flat()) {
    if (!Array.isArray(p) || p.length !== 4 || !p.every((v, i) => Number.isInteger(v) || (i === 2 && v === null))) {
      return [...problems, `a point is not [east, north, height, distance]: ${JSON.stringify(p)}`];
    }
    const [east, north, height, distance] = p;
    if (east < 0 || east >= 700000 || north < 0 || north >= 1300000) return [...problems, 'a point is off the OS grid'];
    if (height !== null && (height < -100 || height > 1500)) return [...problems, `a height of ${height} m is not in Great Britain`];
    if (distance < last) return [...problems, 'distance goes backwards'];
    last = distance;
  }
  return problems;
}
