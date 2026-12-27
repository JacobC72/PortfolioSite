/**
 * Quality tiers (60 fps laptop, 30 fps mid-range phone).
 * The first guess comes from the device; a 2-second frame-time probe then steps down a tier
 * if the median frame rate is under target, at most twice. Tiers never change layout or camera.
 * `?quality=` forces a tier; deterministic mode fixes it (high unless forced) and skips the probe.
 */
import type { QualityTier } from './params';

export interface TierSettings {
  /** Multiplies the device pixel ratio, after the cap. */
  renderScale: number;
  dprCap: number;
  bloom: boolean;
  /** Upper limit on aurora curtains. */
  ribbons: number;
}

// Every tier renders at full resolution (Phase 1b, "Crisp at every tier"): stars are single
// pixels, so upscaling blurs them. Tiers save cost through scene detail instead (never the
// number of stars, which used to jump when a tier changed); the low tier's
// lower cap only matters on high-density phones (3× renders at 1.5×).
export const TIERS: Record<QualityTier, TierSettings> = {
  high: { renderScale: 1, dprCap: 2, bloom: true, ribbons: 3 },
  medium: { renderScale: 1, dprCap: 2, bloom: false, ribbons: 2 },
  low: { renderScale: 1, dprCap: 1.5, bloom: false, ribbons: 2 },
};

export interface Device {
  webgpu: boolean;
  /** Shorter side of the viewport, CSS pixels. */
  shortSide: number;
  /** navigator.deviceMemory in GB (Chromium only). */
  memory?: number | undefined;
  cores?: number | undefined;
}

export function isPhone(d: Pick<Device, 'shortSide'>): boolean {
  return d.shortSide < 600;
}

/** Starting tier before any frames are measured. */
export function initialTier(d: Device): QualityTier {
  const weak = (d.memory !== undefined && d.memory <= 4) || (d.cores !== undefined && d.cores <= 4);
  if (isPhone(d)) return weak ? 'low' : 'medium';
  if (weak) return 'medium';
  return d.webgpu || (d.cores ?? 8) >= 8 ? 'high' : 'medium';
}

/**
 * Built into an Intel processor (UHD, Iris), going by WebGPU's adapter info. These always ended at the
 * lowest tier, after a visible hitch for each step, so they start there. Intel's separate cards are "xe-…".
 */
export function isBuiltInIntel(info: { vendor?: string; architecture?: string } | undefined): boolean {
  return info?.vendor === 'intel' && (info.architecture ?? '').startsWith('gen-');
}

/** Target frame rate the probe checks against (a little under the budget, to allow for noise). */
export function targetFps(d: Pick<Device, 'shortSide'>): number {
  return isPhone(d) ? 28 : 55;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] ?? 0) : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

/** The tier after a probe: one step down if the median frame rate missed the target. */
export function afterProbe(tier: QualityTier, frameSeconds: number[], target: number): QualityTier {
  const fps = 1 / Math.max(median(frameSeconds), 1e-6);
  if (fps >= target) return tier;
  return tier === 'high' ? 'medium' : 'low';
}

/** Device pixel ratio for a tier. */
export function pixelRatio(tier: QualityTier, devicePixelRatio: number): number {
  const t = TIERS[tier];
  return Math.min(devicePixelRatio, t.dprCap) * t.renderScale;
}
