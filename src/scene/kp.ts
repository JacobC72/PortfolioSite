/**
 * The live Kp (SKY-4), fetched once per visit from the Worker's /api/kp (worker/kp.ts). Resolves to
 * null on any failure (no Worker under `astro preview`, NOAA down): the aurora then uses
 * KP_FALLBACK and the readout leaves Kp out. Deterministic mode never calls it.
 */
export async function fetchKp(url = '/api/kp', timeoutMs = 6000): Promise<number | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    const kp = body && typeof body === 'object' ? (body as { kp?: unknown }).kp : undefined;
    return typeof kp === 'number' && Number.isFinite(kp) && kp >= 0 && kp <= 9 ? kp : null;
  } catch {
    return null;
  }
}

/**
 * Which Kp the aurora starts at, and whether to fetch the live one: `?kp=` wins; other
 * deterministic links keep the look's hero Kp (tests and screenshots never touch the network);
 * a live visit starts at the fallback and fetches.
 */
export function initialKp(params: { kp: number | null; deterministic: boolean }, heroKp: number, fallback: number): { kp: number; fetch: boolean } {
  if (params.kp !== null) return { kp: params.kp, fetch: false };
  if (params.deterministic) return { kp: heroKp, fetch: false };
  return { kp: fallback, fetch: true };
}
