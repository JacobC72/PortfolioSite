// The Kp proxy (SKY-4): GET /api/kp returns { kp, time } from NOAA SWPC's planetary K-index, the
// newest 3-hour value, cached at the edge for 15 minutes so a busy page makes one NOAA call per
// quarter hour. Parsing is defensive: NOAA serves an array of objects now
// ({"time_tag":"2026-12-14T18:00:00","Kp":2.33,...}) and served an array of arrays with a header
// row before, so both are accepted; rows that don't parse are skipped; anything else is a 502,
// and the page then falls back to Kp 3 and leaves Kp out of the readout.

export const KP_PATH = '/api/kp';
export const KP_SOURCE = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json';
export const KP_MAX_AGE = 15 * 60;
const TIMEOUT_MS = 5000;

export interface KpReading {
  kp: number;
  /** ISO time (UTC) of the 3-hour interval the value is for. */
  time: string;
}

/** A NOAA time tag ("2026-12-14T18:00:00" or "2026-12-14 18:00:00.000", UTC) as ISO, or null. */
function isoTime(tag: unknown): string | null {
  if (typeof tag !== 'string') return null;
  const t = tag.trim().replace(' ', 'T');
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function kpValue(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 9 ? n : null;
}

/** The newest valid reading in NOAA's feed, in either format, or null. */
export function parseKp(json: unknown): KpReading | null {
  if (!Array.isArray(json)) return null;
  const rows: KpReading[] = [];
  // The older format: a header row, then rows of strings in the same order.
  const header = Array.isArray(json[0]) ? (json[0] as unknown[]) : null;
  const timeAt = header ? header.indexOf('time_tag') : -1;
  const kpAt = header ? header.indexOf('Kp') : -1;
  for (const row of header ? json.slice(1) : json) {
    let time: string | null = null;
    let kp: number | null = null;
    if (Array.isArray(row) && timeAt >= 0 && kpAt >= 0) {
      time = isoTime(row[timeAt]);
      kp = kpValue(row[kpAt]);
    } else if (row && typeof row === 'object' && !Array.isArray(row)) {
      const r = row as Record<string, unknown>;
      time = isoTime(r.time_tag);
      kp = kpValue(r.Kp ?? r.kp);
    }
    if (time !== null && kp !== null) rows.push({ kp, time });
  }
  if (rows.length === 0) return null;
  return rows.reduce((a, b) => (b.time > a.time ? b : a));
}

interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface KpDeps {
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  /** Cloudflare's caches.default; absent in tests that don't exercise it. */
  cache?: EdgeCache | undefined;
  waitUntil?: ((p: Promise<unknown>) => void) | undefined;
}

function json(body: unknown, status: number, maxAge: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': maxAge > 0 ? `public, max-age=${maxAge}` : 'no-store',
    },
  });
}

export async function handleKp(request: Request, deps: KpDeps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method' }, 405, 0);
  // One cache entry whatever the query string.
  const key = new Request(new URL(KP_PATH, request.url).toString());
  const cached = await deps.cache?.match(key);
  if (cached) return cached;

  let reading: KpReading | null = null;
  try {
    const res = await deps.fetch(KP_SOURCE, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    if (res.ok) reading = parseKp(await res.json());
  } catch {
    reading = null;
  }
  if (!reading) return json({ error: 'unavailable' }, 502, 0);

  const response = json(reading, 200, KP_MAX_AGE);
  if (deps.cache) {
    const put = deps.cache.put(key, response.clone());
    if (deps.waitUntil) deps.waitUntil(put);
    else await put;
  }
  return response;
}
