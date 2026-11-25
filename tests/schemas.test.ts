import { describe, expect, it } from 'vitest';
import { pathSchema, researchSchema, siteSchema } from '../src/content/schemas';

const research = {
  title: 'Formality bias in AI detectors',
  summary: '[Placeholder]',
  constellation: 'research',
  kind: 'research',
  status: 'shipped',
  magnitude: 2,
  skyPosition: [0.42, 0.31],
  date: '2026-04',
  context: 'Statistical NLP, UCL',
  metrics: [{ label: '[Placeholder]', value: '[Placeholder]' }],
  tags: ['NLP'],
  links: { report: '', code: '' },
  explainer: 'FormalityAxes',
};

describe('research schema', () => {
  it('accepts the example front matter', () => {
    expect(researchSchema.safeParse(research).success).toBe(true);
  });

  it.each([
    ['magnitude out of range', { magnitude: 6 }],
    ['skyPosition outside 0 to 1', { skyPosition: [1.2, 0.3] }],
    ['date not YYYY-MM', { date: 'April 2026' }],
    ['unknown status', { status: 'draft' }],
    ['wrong kind for the collection', { kind: 'build' }],
    ['http link', { links: { report: 'http://example.com' } }],
    ['more than three metrics', { metrics: Array(4).fill({ label: 'a', value: 'b' }) }],
  ])('rejects %s', (_name, override) => {
    expect(researchSchema.safeParse({ ...research, ...override }).success).toBe(false);
  });

  it('rejects a missing required field', () => {
    const { context: _context, ...rest } = research;
    expect(researchSchema.safeParse(rest).success).toBe(false);
  });

  it('defaults status to shipped', () => {
    const { status: _status, ...rest } = research;
    expect(researchSchema.parse(rest).status).toBe('shipped');
  });
});

describe('path schema', () => {
  const stop = { organisation: 'UCL', role: 'MSc', type: 'education', start: '2025-09', end: '2026-09' };

  it('accepts a stop and an open-ended stop', () => {
    expect(pathSchema.safeParse(stop).success).toBe(true);
    expect(pathSchema.safeParse({ ...stop, end: 'present' }).success).toBe(true);
  });

  it('rejects an end before the start', () => {
    expect(pathSchema.safeParse({ ...stop, end: '2024-01' }).success).toBe(false);
  });
});

describe('site schema', () => {
  const site = {
    name: 'n',
    oneLiner: 'o',
    description: 'd',
    url: 'https://example.com',
    marker: { lookUp: 'a', lookDown: 'f', downloadCv: 'b', getInTouch: 'c', scrollPrompt: 'd', swipePrompt: 'e' },
    links: { email: 'a@b.co', linkedin: '', github: '' },
    plainViewLabel: 'p',
    scene: { alt: 'A night sky over a mountain', unsupported: 'Your browser cannot show the scene' },
  };

  it('requires the look-down label (LU-2)', () => {
    const { lookDown: _lookDown, ...marker } = site.marker;
    expect(siteSchema.safeParse({ ...site, marker }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, marker: { ...site.marker, lookDown: '' } }).success).toBe(false);
  });

  it('rejects an invalid email', () => {
    expect(siteSchema.safeParse(site).success).toBe(true);
    expect(siteSchema.safeParse({ ...site, links: { ...site.links, email: 'not-an-email' } }).success).toBe(false);
  });

  it('requires the scene text alternative and fallback message', () => {
    expect(siteSchema.safeParse({ ...site, scene: { alt: '', unsupported: 'u' } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, scene: { alt: 'a' } }).success).toBe(false);
    const { scene: _scene, ...withoutScene } = site;
    expect(siteSchema.safeParse(withoutScene).success).toBe(false);
  });
});
