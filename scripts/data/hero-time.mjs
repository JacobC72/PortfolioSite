// Searches a year of dark hours for the hero time (phase 1): the moment the Milky Way rises
// from the horizon beside the peak, like the reference photo.
// For each candidate it traces the galactic plane and reports its azimuth at two altitudes.
//
// Usage: npm run data:hero-time [-- peakAzimuth] [--left]
//   peakAzimuth: bearing of Yr Wyddfa from the camera (default 244.5°, the summit from SH 620 548)
//   --left: the band rises left of the peak (phase 1b, the view turned SW); the default is right.
import { Body, Equator, Horizon, MakeTime, Observer, RotateVector, Rotation_GAL_EQJ, Vector } from 'astronomy-engine';

const site = new Observer(53.07, -4.07, 750);
const args = process.argv.slice(2);
const left = args.includes('--left');
const peakAz = Number(args.find((a) => !a.startsWith('--')) ?? 244.5);
/** +1: the band's foot is right of the peak (larger bearing); −1: left. */
const side = left ? -1 : 1;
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

/** Signed difference a − b in degrees, wrapped to −180…180. */
const diff = (a, b) => ((a - b + 540) % 360) - 180;

/** Where the plane crosses an altitude, on the peak's chosen side (within 60° of it). */
function crossing(points, alt) {
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    if ((a.alt - alt) * (b.alt - alt) > 0) continue;
    const t = (alt - a.alt) / (b.alt - a.alt);
    const az = (a.az + t * diff(b.az, a.az) + 360) % 360;
    const off = diff(az, peakAz) * side;
    if (off > -30 && off < 60) return { az, l: a.l };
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
  // Foot 6–25° to the chosen side of the peak; lean > 0 means the band climbs back over the peak.
  const lowOff = diff(low.az, peakAz) * side;
  const lean = diff(low.az, high.az) * side;
  if (lowOff < 6 || lowOff > 25 || lean < -12 || lean > 30) continue;
  const bright = low.l < 100 || low.l > 260 ? 1 : 0; // Cygnus–Aquila side is the bright half
  rows.push({ time: new Date(ms).toISOString().slice(0, 16), lowAz: low.az.toFixed(0), lowL: low.l, highAz: high.az.toFixed(0), lean: lean.toFixed(0), bright });
}
const best = rows.filter((r) => r.bright).slice(0, 40);
console.log(`${rows.length} dark, moonless candidates ${left ? 'left' : 'right'} of ${peakAz}°; first bright-side ones:`);
console.table(best);
