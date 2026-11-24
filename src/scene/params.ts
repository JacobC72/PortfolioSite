/**
 * URL parameters for the scene.
 *
 * Deterministic mode (SKY-7): `?t=<ISO time>&seed=<n>&kp=<0-9>` fixes the sky time, the
 * randomness and the aurora. If any of the three is present the scene is deterministic:
 * animation is frozen, the quality tier is fixed and no frame-time probe runs.
 * Also: `quality=high|medium|low` forces a tier, `perf=1` shows the frame-rate readout.
 */

export const qualityTiers = ['high', 'medium', 'low'] as const;
export type QualityTier = (typeof qualityTiers)[number];

export interface SceneParams {
  /** Sky time. Defaults to the hero time in look.ts when absent or invalid. */
  time: Date | null;
  seed: number;
  /** Planetary K-index, 0 to 9. null = use the look's default. */
  kp: number | null;
  deterministic: boolean;
  quality: QualityTier | null;
  perf: boolean;
}

export const DEFAULT_SEED = 1;

export function parseSceneParams(search: string): SceneParams {
  const q = new URLSearchParams(search);

  let time: Date | null = null;
  const t = q.get('t');
  if (t !== null) {
    const d = new Date(t);
    if (!Number.isNaN(d.getTime())) time = d;
  }

  let seed = DEFAULT_SEED;
  const s = q.get('seed');
  if (s !== null && /^\d{1,10}$/.test(s)) seed = Number(s) >>> 0;

  let kp: number | null = null;
  const k = q.get('kp');
  if (k !== null && k.trim() !== '' && Number.isFinite(Number(k))) {
    kp = Math.min(9, Math.max(0, Number(k)));
  }

  const qual = q.get('quality');
  const quality = (qualityTiers as readonly string[]).includes(qual ?? '') ? (qual as QualityTier) : null;

  return {
    time,
    seed,
    kp,
    deterministic: q.has('t') || q.has('seed') || q.has('kp'),
    quality,
    perf: q.get('perf') === '1',
  };
}
