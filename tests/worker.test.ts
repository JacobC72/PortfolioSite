import { describe, expect, it, vi } from 'vitest';
import worker from '../worker/index';
import { canonicalRedirect } from '../worker/redirect';

describe('canonical redirect', () => {
  it.each([
    ['https://www.jacobcrossley.co.uk/research/x?ref=a', 'https://jacobcrossley.co.uk/research/x?ref=a'],
    ['http://jacobcrossley.co.uk/plain', 'https://jacobcrossley.co.uk/plain'],
    ['http://www.jacobcrossley.co.uk/', 'https://jacobcrossley.co.uk/'],
    ['http://portfolio.jacob-crossley.workers.dev/', 'https://portfolio.jacob-crossley.workers.dev/'],
  ])('sends %s to %s', (from, to) => {
    expect(canonicalRedirect(new URL(from))).toBe(to);
  });

  it('leaves canonical URLs alone', () => {
    expect(canonicalRedirect(new URL('https://jacobcrossley.co.uk/'))).toBeNull();
    expect(canonicalRedirect(new URL('https://jacobcrossley.co.uk/cv.pdf?ref=a'))).toBeNull();
    expect(canonicalRedirect(new URL('https://portfolio.jacob-crossley.workers.dev/'))).toBeNull();
  });

  it('worker answers with a 301 and serves assets otherwise', async () => {
    const env = { ASSETS: { fetch: async () => new Response('site') } };
    const redirect = await worker.fetch(new Request('http://www.jacobcrossley.co.uk/plain'), env);
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get('location')).toBe('https://jacobcrossley.co.uk/plain');

    const page = await worker.fetch(new Request('https://jacobcrossley.co.uk/'), env);
    expect(await page.text()).toBe('site');
  });

  it('routes /api/kp to the Kp proxy, not the assets (SKY-4)', async () => {
    const assets = vi.fn(async () => new Response('site'));
    const noaa = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([{ time_tag: '2026-12-14T18:00:00', Kp: 4 }]));
    try {
      const res = await worker.fetch(new Request('https://jacobcrossley.co.uk/api/kp'), { ASSETS: { fetch: assets } });
      expect(await res.json()).toEqual({ kp: 4, time: '2026-12-14T18:00:00.000Z' });
      expect(assets).not.toHaveBeenCalled();
    } finally {
      noaa.mockRestore();
    }
  });
});
