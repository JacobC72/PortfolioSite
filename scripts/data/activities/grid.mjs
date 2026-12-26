// Latitude and longitude (WGS84, as GPS gives them) to OS National Grid metres, so a trail lies on
// OS Terrain 50. Formulae: Ordnance Survey, "A guide to coordinate systems in Great Britain":
// a Helmert shift (good to about 5 m, against a 50 m terrain grid) and a transverse Mercator.

const RAD = Math.PI / 180;
const WGS84 = { a: 6378137, b: 6356752.314245 };
const AIRY = { a: 6377563.396, b: 6356256.909 };
const e2 = (/** @type {{ a: number, b: number }} */ s) => 1 - (s.b * s.b) / (s.a * s.a);

/** WGS84 to OSGB36, both in degrees. @param {number} lat @param {number} lon */
export function toOsgb36(lat, lon) {
  const phi = lat * RAD;
  const lam = lon * RAD;
  const n = WGS84.a / Math.sqrt(1 - e2(WGS84) * Math.sin(phi) ** 2);
  const x = n * Math.cos(phi) * Math.cos(lam);
  const y = n * Math.cos(phi) * Math.sin(lam);
  const z = n * (1 - e2(WGS84)) * Math.sin(phi);
  const s = 1 + 20.4894e-6;
  const [rx, ry, rz] = [-0.1502, -0.247, -0.8421].map((sec) => (sec / 3600) * RAD);
  const x2 = -446.448 + s * x - rz * y + ry * z;
  const y2 = 125.157 + rz * x + s * y - rx * z;
  const z2 = -542.06 - ry * x + rx * y + s * z;
  const p = Math.hypot(x2, y2);
  let phi2 = Math.atan2(z2, p * (1 - e2(AIRY)));
  for (let i = 0; i < 6; i++) {
    const nu = AIRY.a / Math.sqrt(1 - e2(AIRY) * Math.sin(phi2) ** 2);
    phi2 = Math.atan2(z2 + e2(AIRY) * nu * Math.sin(phi2), p);
  }
  return { lat: phi2 / RAD, lon: Math.atan2(y2, x2) / RAD };
}

/** OSGB36 degrees to National Grid metres. @param {number} lat @param {number} lon */
export function project(lat, lon) {
  const { a, b } = AIRY;
  const F0 = 0.9996012717;
  const phi0 = 49 * RAD;
  const phi = lat * RAD;
  const n = (a - b) / (a + b);
  const sin = Math.sin(phi);
  const cos = Math.cos(phi);
  const tan2 = Math.tan(phi) ** 2;
  const nu = (a * F0) / Math.sqrt(1 - e2(AIRY) * sin * sin);
  const rho = (a * F0 * (1 - e2(AIRY))) / (1 - e2(AIRY) * sin * sin) ** 1.5;
  const eta2 = nu / rho - 1;
  const d = phi - phi0;
  const s = phi + phi0;
  const M =
    b *
    F0 *
    ((1 + n + 1.25 * n ** 2 + 1.25 * n ** 3) * d -
      (3 * n + 3 * n ** 2 + 2.625 * n ** 3) * Math.sin(d) * Math.cos(s) +
      (1.875 * n ** 2 + 1.875 * n ** 3) * Math.sin(2 * d) * Math.cos(2 * s) -
      (35 / 24) * n ** 3 * Math.sin(3 * d) * Math.cos(3 * s));
  const l = lon * RAD + 2 * RAD;
  const north =
    M -
    100000 +
    (nu / 2) * sin * cos * l ** 2 +
    (nu / 24) * sin * cos ** 3 * (5 - tan2 + 9 * eta2) * l ** 4 +
    (nu / 720) * sin * cos ** 5 * (61 - 58 * tan2 + tan2 ** 2) * l ** 6;
  const east =
    400000 +
    nu * cos * l +
    (nu / 6) * cos ** 3 * (nu / rho - tan2) * l ** 3 +
    (nu / 120) * cos ** 5 * (5 - 18 * tan2 + tan2 ** 2 + 14 * eta2 - 58 * tan2 * eta2) * l ** 5;
  return { east, north };
}

/** WGS84 degrees to National Grid metres. @param {number} lat @param {number} lon */
export function toGrid(lat, lon) {
  const o = toOsgb36(lat, lon);
  return project(o.lat, o.lon);
}

/** The OS 10 km tile a point is in, e.g. "sh65"; null off the grid. @param {number} east @param {number} north */
export function tileOf(east, north) {
  const e = Math.floor(east / 100000);
  const n = Math.floor(north / 100000);
  if (!(e >= 0 && e < 7 && n >= 0 && n < 13)) return null;
  const letter = (/** @type {number} */ i) => String.fromCharCode(97 + (i > 7 ? i + 1 : i)); // no "i"
  const l1 = 19 - n - ((19 - n) % 5) + Math.floor((e + 10) / 5);
  const l2 = (((19 - n) * 5) % 25) + (e % 5);
  return `${letter(l1)}${letter(l2)}${Math.floor((east % 100000) / 10000)}${Math.floor((north % 100000) / 10000)}`;
}
