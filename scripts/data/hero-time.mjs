// Searches a year of dark hours for the hero time (phase 1): the moment the Milky Way rises
// from the horizon just right of the peak, like the reference photo (which also leans left as it
// climbs; from this WSW view the band stands nearly upright instead).
// For each candidate it traces the galactic plane and reports its azimuth at two altitudes.
//
// Usage: npm run data:hero-time [-- peakAzimuth]   (default 254°, Yr Wyddfa from above Glaslyn)
import { Body, Equator, Horizon, MakeTime, Observer, RotateVector, Rotation_GAL_EQJ, Vector } from 'astronomy-engine';

const site = new Observer(53.07, -4.07, 750);
const peakAz = Number(process.argv[2] ?? 254);
const toEqj = Rotation_GAL_EQJ();

/** Alt/az of galactic longitude l (degrees) on the plane, at a time. */
function planePoint(time, l) {
  const r = (l * Math.PI) / 180;
  const v = RotateVector(toEqj, new Vector(Math.cos(r), Math.sin(r), 0, time));
  const ra = ((Math.atan2(v.y, v.x) * 12) / Math.PI + 24) % 24;
  const dec = (Math.asin(v.z) * 180) / Math.PI;
  const h = Horizon(time, site, ra, dec);
  return { l, alt: h.altitude, az: h.azimuth };
}

/** Where the plane crosses an altitude, on the western side near the peak. */
function crossing(points, alt) {
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if ((a.alt - alt) * (b.alt - alt) > 0) continue;
    const t = (alt - a.alt) / (b.alt - a.alt);
    const az = a.az + t * (((b.az - a.az + 540) % 360) - 180);
    if (az > peakAz - 30 && az < peakAz + 60) return { az, l: a.l };
  }
  return null;
}

const rows = [];
const start = Date.UTC(2026, 0, 1);
for (let ms = start; ms < start + 365 * 864e5; ms += 15 * 60e3) {
  const time = MakeTime(new Date(ms));
  const sun = Equator(Body.Sun, time, site, true, true);
  if (Horizon(time, site, sun.ra, sun.dec).altitude > -18) continue;
  const moon = Equator(Body.Moon, time, site, true, true);
  if (Horizon(time, site, moon.ra, moon.dec).altitude > 0) continue;
  const points = [];
  for (let l = 0; l < 360; l += 2) points.push(planePoint(time, l));
  const low = crossing(points, 8);
  const high = crossing(points, 40);
  if (!low || !high) continue;
  // Low end a little right of the peak, high end leaning left (towards the frame's top centre).
  const lowOff = low.az - peakAz;
  const lean = low.az - high.az;
  if (process.env.DEBUG && new Date(ms).getUTCMinutes() === 0 && new Date(ms).getUTCDate() === 1) {
    console.log(new Date(ms).toISOString().slice(0, 16), { lowAz: Math.round(low.az), lowL: low.l, highAz: Math.round(high.az), highL: high.l });
  }
  // From WSW the band never leans left the way the photo's does; nearly upright is the best on offer.
  if (lowOff < 6 || lowOff > 25 || lean < -12 || lean > 30) continue;
  const bright = low.l < 100 || low.l > 260 ? 1 : 0; // Cygnus–Aquila side is the bright half
  rows.push({ time: new Date(ms).toISOString().slice(0, 16), lowAz: low.az.toFixed(0), lowL: low.l, highAz: high.az.toFixed(0), lean: lean.toFixed(0), bright });
}
const best = rows.filter((r) => r.bright).slice(0, 40);
console.log(`${rows.length} dark, moonless candidates; first bright-side ones:`);
console.table(best);
