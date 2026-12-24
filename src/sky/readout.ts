/**
 * The readout's text (SKY-5), from site.yaml's copy and what the scene reports in `window.__view`.
 * Pure, so it is unit-tested (tests/sky-readout.test.ts). A part is null until it is known, and
 * Kp stays null when the live value couldn't be had.
 */
export interface ReadoutCopy {
  moon: string;
  kp: string;
  phases: Record<string, string>;
}

export interface ReadoutState {
  moon?: { phase: string } | undefined;
  kp?: number | null | undefined;
}

export function readoutParts(copy: ReadoutCopy, state: ReadoutState): { moon: string | null; kp: string | null } {
  const phase = state.moon ? copy.phases[state.moon.phase] : undefined;
  const kp = typeof state.kp === 'number' && Number.isFinite(state.kp) ? String(Math.round(state.kp)) : null;
  return {
    moon: phase ? copy.moon.replace('{phase}', phase) : null,
    kp: kp === null ? null : copy.kp.replace('{kp}', kp),
  };
}
