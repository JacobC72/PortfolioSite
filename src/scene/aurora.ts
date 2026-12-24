/**
 * Kp to aurora (SKY-4): one pure function, so the mapping is unit-tested (tests/scene-aurora.test.ts)
 * and the shader only draws what it is given. Below Kp 2 there is none; Kp 3–4 is a faint glow on
 * the northern horizon; 5–6 curtains; 7–9 tall and bright. Where it stands in the sky is artistic
 * set per composition in look.ts.
 */

/** The Kp used when the live value can't be had (the Worker is down, or `astro preview`). */
export const KP_FALLBACK = 3;

export interface AuroraLevel {
  /** Brightness, 0 to 1 (the look's aurora brightness scales it). */
  gain: number;
  /** How far above their lower edge the curtains reach, radians. */
  reach: number;
}

export function auroraFor(kp: number): AuroraLevel {
  const k = Number.isFinite(kp) ? Math.min(9, Math.max(0, kp)) : KP_FALLBACK;
  const t = Math.min(1, Math.max(0, (k - 2) / 6));
  return { gain: t * t * (3 - 2 * t), reach: 0.05 + 0.022 * k };
}
