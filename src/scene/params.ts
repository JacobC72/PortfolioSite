/**
 * URL parameters for the scene.
 *
 * Deterministic mode (SKY-7): `?t=<ISO time>&seed=<n>&kp=<0-9>` fixes the sky time, the
 * randomness and the aurora. If any of the three is present the scene is deterministic:
 * animation is frozen, the quality tier is fixed and no frame-time probe runs.
 * `moon=<ISO time>` sets the moon's time alone (SKY-3: tonight's moon over the hero night); without
 * it the moon follows ?t=, or the clock.
 * `meteor=<0-1>` shows one shooting star (from the seed), stopped that far along its path, for
 * screenshots; otherwise deterministic mode has none (SKY-6).
 * Also: `quality=high|medium|low` forces a tier, `perf=1` shows the frame-rate readout.
 */

export const qualityTiers = ['high', 'medium', 'low'] as const;
export type QualityTier = (typeof qualityTiers)[number];

export interface SceneParams {
  /** Sky time. Defaults to the hero time in look.ts when absent or invalid (src/scene/sky-time.ts). */
  time: Date | null;
  /** The moon's time (`?moon=`), for showing a phase over the hero night. Else ?t=, else the clock. */
  moonTime: Date | null;
  seed: number;
  /** Planetary K-index, 0 to 9. null = use the look's default. */
  kp: number | null;
  /** `?meteor=`: a fixed shooting star at this progress (0 to 1), or null. */
  meteor: number | null;
  deterministic: boolean;
  quality: QualityTier | null;
  perf: boolean;
}

export const DEFAULT_SEED = 1;

export function parseSceneParams(search: string): SceneParams {
  const q = new URLSearchParams(search);

  const dateParam = (name: string): Date | null => {
    const v = q.get(name);
    if (v === null) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const time = dateParam('t');
  const moonTime = dateParam('moon');

  let seed = DEFAULT_SEED;
  const s = q.get('seed');
  if (s !== null && /^\d{1,10}$/.test(s)) seed = Number(s) >>> 0;

  let kp: number | null = null;
  const k = q.get('kp');
  if (k !== null && k.trim() !== '' && Number.isFinite(Number(k))) {
    kp = Math.min(9, Math.max(0, Number(k)));
  }

  let meteor: number | null = null;
  const mt = q.get('meteor');
  if (mt !== null && mt.trim() !== '' && Number.isFinite(Number(mt))) {
    meteor = Math.min(1, Math.max(0, Number(mt)));
  }

  const qual = q.get('quality');
  const quality = (qualityTiers as readonly string[]).includes(qual ?? '') ? (qual as QualityTier) : null;

  return {
    time,
    moonTime,
    seed,
    kp,
    meteor,
    deterministic: q.has('t') || q.has('seed') || q.has('kp') || q.has('moon'),
    quality,
    perf: q.get('perf') === '1',
  };
}
