import { describe, expect, it } from 'vitest';
import { activitySchema, hobbySchema, learningSchema, pathSchema, researchSchema, siteSchema } from '../src/content/schemas';

const research = {
  title: 'Formality bias in AI detectors',
  summary: '[Placeholder]',
  constellation: 'research',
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
    ['wrong section for the collection', { constellation: 'projects' }],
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

describe('hobby, learning and activity schemas', () => {
  const hobby = { title: 'Hiking', summary: 's', constellation: 'hobbies', magnitude: 2, skyPosition: [0, 0.35] };

  it('accepts an undated hobby, in Hobbies only', () => {
    expect(hobbySchema.safeParse(hobby).success).toBe(true);
    expect(hobbySchema.safeParse({ ...hobby, constellation: 'research' }).success).toBe(false);
  });

  it('requires a course to say who runs it, and a date', () => {
    const course = { ...hobby, title: 'Applied AI Lab', constellation: 'learning', context: 'WorldQuant University', date: '2024-01' };
    expect(learningSchema.safeParse(course).success).toBe(true);
    const { context: _context, ...noContext } = course;
    expect(learningSchema.safeParse(noContext).success).toBe(false);
    const { date: _date, ...noDate } = course;
    expect(learningSchema.safeParse(noDate).success).toBe(false);
  });

  it('requires an activity to name its hobby', () => {
    const activity = { title: 't', summary: 's', hobby: 'hiking', date: '2026-01' };
    expect(activitySchema.safeParse(activity).success).toBe(true);
    expect(activitySchema.safeParse({ ...activity, hobby: '' }).success).toBe(false);
    expect(activitySchema.safeParse({ ...activity, track: 'route.kml' }).success).toBe(false);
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
    skyPage: { title: 't', description: 'd' },
    sky: {
      key: {
        title: 'Key',
        forming: 'f',
      },
      navLabel: 'n',
    },
    panel: {
      close: 'Close',
      present: 'Present',
      links: { report: 'r', code: 'c', slides: 's', live: 'l' },
    },
  };

  it('requires the key title and the nebula name (SN-6)', () => {
    expect(siteSchema.safeParse({ ...site, sky: { ...site.sky, key: { ...site.sky.key, title: '' } } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, sky: { ...site.sky, key: { ...site.sky.key, forming: '' } } }).success).toBe(false);
  });

  it('requires a name for the keyboard list of stars (SN-5)', () => {
    expect(siteSchema.safeParse(site).success).toBe(true);
    expect(siteSchema.safeParse({ ...site, sky: { ...site.sky, navLabel: '' } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, sky: { key: site.sky.key } }).success).toBe(false);
  });

  it('requires the panel copy: close and link labels (SN-3, SN-4)', () => {
    expect(siteSchema.safeParse({ ...site, panel: { ...site.panel, close: '' } }).success).toBe(false);
    const { slides: _slides, ...links } = site.panel.links;
    expect(siteSchema.safeParse({ ...site, panel: { ...site.panel, links } }).success).toBe(false);
  });

  it('requires the /sky page title and description', () => {
    const { skyPage: _skyPage, ...withoutSkyPage } = site;
    expect(siteSchema.safeParse(withoutSkyPage).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, skyPage: { title: 't', description: '' } }).success).toBe(false);
  });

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
