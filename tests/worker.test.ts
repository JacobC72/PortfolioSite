import { describe, expect, it } from 'vitest';
import worker from '../worker/index';
import { wwwToApex } from '../worker/redirect';

describe('www redirect', () => {
  it('sends www to the apex, keeping path and query', () => {
    expect(wwwToApex(new URL('https://www.jacobcrossley.co.uk/research/x?ref=a'))).toBe(
      'https://jacobcrossley.co.uk/research/x?ref=a',
    );
  });

  it('leaves the apex and workers.dev alone', () => {
    expect(wwwToApex(new URL('https://jacobcrossley.co.uk/'))).toBeNull();
    expect(wwwToApex(new URL('https://portfolio.jacob-crossley.workers.dev/'))).toBeNull();
  });

  it('worker answers www with a 301 and serves assets otherwise', async () => {
    const env = { ASSETS: { fetch: async () => new Response('site') } };
    const redirect = await worker.fetch(new Request('https://www.jacobcrossley.co.uk/plain'), env);
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get('location')).toBe('https://jacobcrossley.co.uk/plain');

    const page = await worker.fetch(new Request('https://jacobcrossley.co.uk/'), env);
    expect(await page.text()).toBe('site');
  });
});
