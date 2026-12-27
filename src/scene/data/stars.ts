/**
 * Star data (SKY-1): decodes public/scene/stars.bin (Yale BSC5, built by scripts/data/stars.mjs)
 * and adds seeded faint stars along the galactic plane for photographic density (SKY-7).
 * Pure functions, unit-tested.
 */
import { EQJ_TO_GAL, apply, radec, transpose, type Vec3 } from '../astro/coords';
import { streamFor } from '../random';

export const STAR_BYTES = 10;

export interface Star {
  /** J2000 unit direction. */
  dir: Vec3;
  /** Visual magnitude. */
  mag: number;
  /** B−V colour index. */
  bv: number;
}

export function decodeStars(buffer: ArrayBuffer): Star[] {
  const view = new DataView(buffer);
  const n = buffer.byteLength / STAR_BYTES;
  if (!Number.isInteger(n)) throw new Error(`stars.bin is ${buffer.byteLength} bytes, not a multiple of ${STAR_BYTES}`);
  const stars: Star[] = [];
  for (let i = 0; i < n; i++) {
    const o = i * STAR_BYTES;
    stars.push({
      dir: radec(view.getFloat32(o, true), view.getFloat32(o + 4, true)),
      mag: view.getInt8(o + 8) / 10,
      bv: view.getInt8(o + 9) / 50,
    });
  }
  return stars;
}

const GAL_TO_EQJ = transpose(EQJ_TO_GAL);

/**
 * Faint stars (magnitude 6.5 to 10, more of them the fainter they are) for density beyond the catalogue: 70% hug the galactic
 * plane (latitude ~ normal, σ 12°), weighted towards the galactic centre; 30% are spread
 * evenly. Same seed, same stars.
 */
export function faintStars(count: number, seed: number): Star[] {
  const rand = streamFor(seed, 'faint-stars');
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const stars: Star[] = [];
  for (let i = 0; i < count; i++) {
    let l: number;
    let b: number;
    if (rand() < 0.7) {
      // Longitude: denser towards l = 0 (a wrapped normal, σ 70°, plus a uniform floor).
      l = rand() < 0.6 ? gauss() * 1.2 : (rand() * 2 - 1) * Math.PI;
      b = Math.max(-1.5, Math.min(1.5, gauss() * 0.21));
    } else {
      l = rand() * 2 * Math.PI;
      b = Math.asin(rand() * 2 - 1);
    }
    const g: Vec3 = [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)];
    stars.push({ dir: apply(GAL_TO_EQJ, g), mag: 6.5 + 3.5 * Math.sqrt(rand()), bv: 0.2 + gauss() * 0.35 });
  }
  return stars;
}

/** Linear RGB of a star from its B−V index (Ballesteros' temperature, then a blackbody fit), max channel 1. */
export function starColour(bv: number): Vec3 {
  const b = Math.max(-0.4, Math.min(2, bv));
  const t = 4600 * (1 / (0.92 * b + 1.7) + 1 / (0.92 * b + 0.62));
  // Tanner Helland's blackbody approximation (sRGB 0–255), then to linear.
  const k = t / 100;
  const r = k <= 66 ? 255 : 329.698727446 * Math.pow(k - 60, -0.1332047592);
  const g = k <= 66 ? 99.4708025861 * Math.log(k) - 161.1195681661 : 288.1221695283 * Math.pow(k - 60, -0.0755148492);
  const bl = k >= 66 ? 255 : k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307;
  const lin = (c: number) => {
    const s = Math.max(0, Math.min(255, c)) / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const rgb: Vec3 = [lin(r), lin(g), lin(bl)];
  const m = Math.max(...rgb);
  return [rgb[0] / m, rgb[1] / m, rgb[2] / m];
}
