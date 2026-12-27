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
  /** How far the load has got (LS-1): the page keeps its still until all of it is done. */
  load: {
    /** The pictures have downloaded: nothing is drawn before then. */
    pictures: boolean;
    /** Frames drawn since everything was compiled. */
    painted: number;
    /** The graphics chip has finished the first of them. */
    warm: boolean;
    /** Tonight's Kp has arrived, failed, or isn't needed. */
    kpKnown: boolean;
    /** The page has been told to show the scene. */
    live: boolean;
  };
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
    load: { pictures: false, painted: 0, warm: false, kpKnown: !kp.fetch, live: false },
    update: () => applyLook(uniforms, look),
    stats: new SceneStats(),
  };
}

/**
 * Dev only, for comparing variants in screenshots:
 * `?look.<path>=<value>` overrides one look value, e.g. `?look.ground.exposure=0.1`.
 */
function applyDevOverrides(look: Look, q: URLSearchParams): void {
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
export async function loadMilkyWay(texture: Texture, base = '/scene'): Promise<void> {
  const blob = await fetch(`${base}/milkyway-4k.webp`).then((r) => r.blob());
  texture.image = await createImageBitmap(blob, { imageOrientation: 'flipY' });
  texture.flipY = false; // ImageBitmaps can't be flipped on upload, so they are flipped on decode
  texture.needsUpdate = true;
}

/**
 * Loads the moon's face, and the pre-rendered ground with its moonlight, into their shared textures.
 * `portrait` picks the moonlight drawn for the moon's place in that frame (look.ts).
 */
export async function loadPictures(u: Uniforms, portrait: boolean, base = '/scene'): Promise<void> {
  const load = async (texture: Texture, file: string) => {
    const blob = await fetch(`${base}/${file}`).then((r) => r.blob());
    texture.image = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    texture.flipY = false; // flipped on decode, as for the Milky Way
    texture.needsUpdate = true;
  };
  // A portrait frame never turns far enough to show the side piece: fetched only if the screen turns.
  const side = () => [load(u.sideMap, 'ground-side.webp'), load(u.sideKeyMap, 'ground-side-key.webp')];
  if (portrait) window.matchMedia('(orientation: landscape)').addEventListener('change', () => void Promise.all(side()), { once: true });
  await Promise.all([
    load(u.groundMap, 'ground.webp'),
    load(u.groundKeyMap, portrait ? 'ground-key-portrait.webp' : 'ground-key.webp'),
    ...(portrait ? [] : side()),
    load(u.moonMap, 'moon.webp'),
  ]);
}
