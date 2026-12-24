/** SKY-4: the Kp proxy (worker/kp.ts): NOAA's feed in both formats, garbage, a timeout, the cache. */
import { describe, expect, it, vi } from 'vitest';
import { KP_MAX_AGE, KP_SOURCE, handleKp, parseKp } from '../worker/kp';

// NOAA's current format (checked 2026-12-14): an array of objects.
const OBJECTS = [
  { time_tag: '2026-12-14T12:00:00', Kp: 2.0, a_running: 7, station_count: 8 },
  { time_tag: '2026-12-14T18:00:00', Kp: 2.33, a_running: 9, station_count: 8 },
  { time_tag: '2026-12-14T15:00:00', Kp: 2.67, a_running: 12, station_count: 8 },
];
// The earlier format: a header row, then rows of strings.
const ARRAYS = [
  ['time_tag', 'Kp', 'a_running', 'station_count'],
  ['2026-12-14 15:00:00.000', '2.67', '12', '8'],
  ['2026-12-14 18:00:00.000', '5.33', '56', '8'],
];

describe('parseKp', () => {
  it('reads the newest row of the current format (objects), whatever the order', () => {
    expect(parseKp(OBJECTS)).toEqual({ kp: 2.33, time: '2026-12-14T18:00:00.000Z' });
  });

  it('reads the earlier format (a header row, then strings)', () => {
    expect(parseKp(ARRAYS)).toEqual({ kp: 5.33, time: '2026-12-14T18:00:00.000Z' });
  });

  it('skips rows that don\'t parse and keeps the rest', () => {
    const rows = [
      ...OBJECTS.slice(0, 1),
      { time_tag: '2026-12-14T21:00:00', Kp: 'storm' },
      { time_tag: 'not a time', Kp: 4 },
      { time_tag: '2026-12-15T00:00:00', Kp: 12 },
      { time_tag: '2026-12-15T03:00:00', Kp: null },
      null,
      7,
    ];
    expect(parseKp(rows)).toEqual({ kp: 2, time: '2026-12-14T12:00:00.000Z' });
  });

  it('returns null for anything else', () => {
    for (const bad of [null, {}, 'Kp 5', [], [['time_tag', 'kp_index']], [['a', 'b'], ['c', 'd']], [{ foo: 1 }]]) {
      expect(parseKp(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

function memoryCache() {
  const store = new Map<string, Response>();
  return {
    store,
    match: async (r: Request) => store.get(r.url)?.clone(),
    put: async (r: Request, res: Response) => {
      store.set(r.url, res);
    },
  };
}

const request = (q = '') => new Request(`https://jacobcrossley.co.uk/api/kp${q}`);

describe('handleKp', () => {
  it('answers { kp, time }, cacheable for 15 minutes', async () => {
    const fetch = vi.fn(async () => Response.json(OBJECTS));
    const res = await handleKp(request(), { fetch });
    expect(fetch).toHaveBeenCalledWith(KP_SOURCE, expect.anything());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(`public, max-age=${KP_MAX_AGE}`);
    expect(await res.json()).toEqual({ kp: 2.33, time: '2026-12-14T18:00:00.000Z' });
  });

  it('serves from the edge cache within 15 minutes: one NOAA call, whatever the query string', async () => {
    const cache = memoryCache();
    const fetch = vi.fn(async () => Response.json(OBJECTS));
    const first = await handleKp(request(), { fetch, cache });
    const second = await handleKp(request('?v=2'), { fetch, cache });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await second.json()).toEqual(await first.json());
  });

  it('is a 502, uncached, when NOAA fails, sends garbage or times out', async () => {
    const failures: (() => Promise<Response>)[] = [
      async () => new Response('down', { status: 503 }),
      async () => new Response('<html>not json</html>'),
      async () => Response.json({ message: 'moved' }),
      async () => Promise.reject(new DOMException('The operation timed out.', 'TimeoutError')),
    ];
    for (const f of failures) {
      const cache = memoryCache();
      const res = await handleKp(request(), { fetch: f, cache });
      expect(res.status).toBe(502);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(cache.store.size).toBe(0);
    }
  });

  it('gives up on NOAA after a few seconds', async () => {
    let signal: AbortSignal | undefined;
    await handleKp(request(), {
      fetch: async (_url, init) => {
        signal = init?.signal ?? undefined;
        return Response.json(OBJECTS);
      },
    });
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it('only answers GET and HEAD', async () => {
    const res = await handleKp(new Request('https://jacobcrossley.co.uk/api/kp', { method: 'POST' }), { fetch: vi.fn() });
    expect(res.status).toBe(405);
  });
});
