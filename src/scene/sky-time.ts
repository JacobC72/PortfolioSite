/**
 * Which moment the stars and the Milky Way show. Pure, so it is unit-tested.
 *
 * The sky is the composed hero night (with the real time, the Milky Way
 * leaves the frame about half the time). Only the
 * moon, the aurora, the meteors and the readout are live.
 * 1. `?t=` (deterministic mode, SKY-7) fixes it: tests use it to show other nights.
 * 2. A time typed into the tuning panel (the look's hero time, edited) comes next.
 * 3. Otherwise it is the hero time in look.ts.
 */
/** The moon moves about 0.04° in this time, so stepping its time by it can't be seen. */
export const MOON_STEP_MS = 10_000;

/**
 * Which moment the moon shows (SKY-3): it is real. `?moon=` sets it alone (a phase over the hero
 * night, for screenshots), else `?t=`, else the clock, stepped so it is recomputed six times a minute.
 */
export function moonTime(moonParam: Date | null, fixed: Date | null, now: number): Date {
  return moonParam ?? fixed ?? new Date(Math.floor(now / MOON_STEP_MS) * MOON_STEP_MS);
}

export function skyTime(fixed: Date | null, heroTime: string, defaultHeroTime: string): Date {
  if (fixed) return fixed;
  const d = new Date(heroTime);
  return Number.isNaN(d.getTime()) ? new Date(defaultHeroTime) : d;
}
