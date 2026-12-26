// Reads an activity's track from GPX, TCX or FIT, gzipped or not (BW-1). Only latitude, longitude
// and height are ever taken: times, heart rate and everything else stay in the raw file.
import { gunzipSync, strFromU8 } from 'fflate';

/** @typedef {{ lat: number, lon: number, height: number | null }} Point */

/** Semicircles (FIT's angle unit) to degrees. */
const SEMI = 180 / 2 ** 31;

/** @returns {Point[]} */
const usable = (/** @type {Point[]} */ points) =>
  points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && !(p.lat === 0 && p.lon === 0));

/** Number(''), Number(null) are 0, so a missing value needs its own answer. */
const numberIn = (/** @type {RegExpExecArray | null} */ m) => (m?.[1] === undefined ? Number.NaN : Number(m[1]));
const heightIn = (/** @type {RegExpExecArray | null} */ m) => {
  const h = numberIn(m);
  return Number.isFinite(h) ? h : null;
};

/** @param {string} xml @returns {Point[]} */
export function readGpx(xml) {
  const points = [];
  for (const [, attrs = '', body = ''] of xml.matchAll(/<trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/g)) {
    points.push({
      lat: numberIn(/\blat\s*=\s*["']([^"']+)["']/.exec(attrs)),
      lon: numberIn(/\blon\s*=\s*["']([^"']+)["']/.exec(attrs)),
      height: heightIn(/<ele>\s*([^<\s]+)\s*<\/ele>/.exec(body)),
    });
  }
  return usable(points);
}

/** @param {string} xml @returns {Point[]} */
export function readTcx(xml) {
  const points = [];
  for (const [, body = ''] of xml.matchAll(/<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/g)) {
    points.push({
      lat: numberIn(/<LatitudeDegrees>\s*([^<\s]+)/.exec(body)),
      lon: numberIn(/<LongitudeDegrees>\s*([^<\s]+)/.exec(body)),
      height: heightIn(/<AltitudeMeters>\s*([^<\s]+)/.exec(body)),
    });
  }
  return usable(points);
}

/**
 * The position and height in a FIT file's "record" messages (global message 20). Every other
 * message is stepped over by the size its definition gives.
 * @param {Uint8Array} bytes @returns {Point[]}
 */
export function readFit(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const points = [];
  let at = 0;
  // A FIT file may be several, one after another, each with its own header and checksum.
  while (at + 12 <= bytes.length) {
    const headerSize = view.getUint8(at);
    if (headerSize < 12 || strFromU8(bytes.subarray(at + 8, at + 12)) !== '.FIT') throw new Error('Not a FIT file');
    const end = at + headerSize + view.getUint32(at + 4, true);
    if (end > bytes.length) throw new Error('FIT file is cut short');
    let p = at + headerSize;
    /** @type {Map<number, { little: boolean, global: number, fields: { num: number, size: number }[], size: number }>} */
    const definitions = new Map();
    while (p < end) {
      const header = view.getUint8(p++);
      const compressed = (header & 0x80) !== 0;
      if (!compressed && header & 0x40) {
        const little = view.getUint8(p + 1) === 0;
        const global = view.getUint16(p + 2, little);
        const count = view.getUint8(p + 4);
        p += 5;
        const fields = [];
        let size = 0;
        for (let i = 0; i < count; i++, p += 3) {
          const field = { num: view.getUint8(p), size: view.getUint8(p + 1) };
          fields.push(field);
          size += field.size;
        }
        if (header & 0x20) {
          // Developer fields come after the standard ones: only their sizes matter here.
          const extra = view.getUint8(p++);
          for (let i = 0; i < extra; i++, p += 3) size += view.getUint8(p + 1);
        }
        definitions.set(header & 0x0f, { little, global, fields, size });
        continue;
      }
      const def = definitions.get(compressed ? (header >> 5) & 0x03 : header & 0x0f);
      if (!def) throw new Error('FIT data message without a definition');
      if (def.global === 20) {
        let q = p;
        let lat = Number.NaN;
        let lon = Number.NaN;
        let height = null;
        let enhanced = null;
        for (const { num, size } of def.fields) {
          if ((num === 0 || num === 1) && size === 4) {
            const v = view.getInt32(q, def.little);
            if (v !== 0x7fffffff) {
              if (num === 0) lat = v * SEMI;
              else lon = v * SEMI;
            }
          } else if (num === 2 && size === 2) {
            const v = view.getUint16(q, def.little);
            if (v !== 0xffff) height = v / 5 - 500;
          } else if (num === 78 && size === 4) {
            const v = view.getUint32(q, def.little);
            if (v !== 0xffffffff) enhanced = v / 5 - 500;
          }
          q += size;
        }
        points.push({ lat, lon, height: enhanced ?? height });
      }
      p += def.size;
    }
    at = end + 2; // the checksum
  }
  return usable(points);
}

/** @param {string} name The file's name, e.g. "activities/123.fit.gz". @param {Uint8Array} bytes @returns {Point[]} */
export function readTrack(name, bytes) {
  const plain = /\.gz$/i.test(name) ? gunzipSync(bytes) : bytes;
  const kind = /\.(gpx|tcx|fit)(?:\.gz)?$/i.exec(name)?.[1]?.toLowerCase();
  if (kind === 'fit') return readFit(plain);
  if (kind === 'gpx') return readGpx(strFromU8(plain));
  if (kind === 'tcx') return readTcx(strFromU8(plain));
  throw new Error(`Unknown track type: ${name}`);
}
