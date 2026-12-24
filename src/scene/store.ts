/**
 * The scene's shared state: URL parameters, the live look (edited by the tuning panel),
 * the shader uniforms and the loaded data. One instance per page load.
 */
import { KP_FALLBACK } from './aurora';
import { initialKp } from './kp';
import { LOOK, type Look } from './look';
import { meteorMode } from './meteors';
import { parseSceneParams, type SceneParams } from './params';
import { applyLook, createUniforms, type Uniforms } from './shaders/uniforms';
import type { Texture } from 'three/webgpu';
import { decodeStars, type Star } from './data/stars';
import { decodeTerrain, type Terrain, type TerrainMeta } from './data/terrain';

export interface SceneStore {
  params: SceneParams;
  look: Look;
  uniforms: Uniforms;
  /** True when the live Kp should be fetched (a live visit with no ?kp=; SKY-4). */
  fetchKp: boolean;
  /** True when animation time must not advance (deterministic mode or reduced motion). */
  frozen: boolean;
  /** Shooting stars (SKY-6): coming live, one fixed in place (`?meteor=`), or none. */
  meteors: ReturnType<typeof meteorMode>;
  /** Call after editing `look`, so the uniforms follow. */
  update: () => void;
  /** Frame statistics for the ?perf readout. */
  stats: SceneStats;
}

export class SceneStats {
  tier = '';
  backend = '';
  /** Exponential moving average of the frame time, seconds. */
  frameTime = 0;
  frame(delta: number): void {
    this.frameTime = this.frameTime === 0 ? delta : this.frameTime * 0.95 + delta * 0.05;
  }
  get fps(): number {
    return this.frameTime > 0 ? 1 / this.frameTime : 0;
  }
}

export function createStore(search: string, reducedMotion: boolean): SceneStore {
  const params = parseSceneParams(search);
  const look = structuredClone(LOOK);
  const kp = initialKp(params, LOOK.kp, KP_FALLBACK);
  look.kp = kp.kp;
  if (import.meta.env.DEV) applyDevOverrides(look, new URLSearchParams(search));
  const uniforms = createUniforms(look);
  return {
    params,
    look,
    uniforms,
    fetchKp: kp.fetch,
    frozen: params.deterministic || reducedMotion,
    meteors: meteorMode({ deterministic: params.deterministic, fixed: params.meteor, reducedMotion }),
    update: () => applyLook(uniforms, look),
    stats: new SceneStats(),
  };
}

/**
 * Dev only, for comparing variants in screenshots:
 * - `?debug=terrain` draws light ground against a dark sky, to check silhouettes and the lake.
 * - `?look.<path>=<value>` overrides one look value, e.g. `?look.terrain.exaggeration=1.5`.
 */
function applyDevOverrides(look: Look, q: URLSearchParams): void {
  if (q.get('debug') === 'terrain') {
    Object.assign(look.terrain, { near: '#6a6a6a', haze: '#d8dcf0', hazeDensity: 0.15, skylight: 0 });
    Object.assign(look.sky, { zenith: '#000000', horizon: '#2a4aa0' });
  }
  for (const [key, raw] of q) {
    if (!key.startsWith('look.')) continue;
    const path = key.slice(5).split('.');
    const last = path.pop();
    let target: Record<string, unknown> = look as unknown as Record<string, unknown>;
    for (const p of path) target = target[p] as Record<string, unknown>;
    if (last === undefined || !target || !(last in target)) continue;
    target[last] = typeof target[last] === 'number' ? Number(raw) : raw;
  }
}

export async function loadStars(base = '/scene'): Promise<Star[]> {
  return decodeStars(await fetch(`${base}/stars.bin`).then((r) => r.arrayBuffer()));
}

/** Loads the Milky Way image into the shared texture (4k, or 2k when `small`). The sky shows without it until then. */
export async function loadMilkyWay(texture: Texture, small: boolean, base = '/scene'): Promise<void> {
  const blob = await fetch(`${base}/milkyway-${small ? '2k' : '4k'}.webp`).then((r) => r.blob());
  texture.image = await createImageBitmap(blob, { imageOrientation: 'flipY' });
  texture.flipY = false; // ImageBitmaps can't be flipped on upload, so they are flipped on decode
  texture.needsUpdate = true;
}

export async function loadTerrain(base = '/scene'): Promise<Terrain> {
  const [meta, bin] = await Promise.all([
    fetch(`${base}/terrain.json`).then((r) => r.json() as Promise<TerrainMeta>),
    fetch(`${base}/terrain.bin`).then((r) => r.arrayBuffer()),
  ]);
  return decodeTerrain(bin, meta);
}
