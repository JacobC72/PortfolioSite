import { describe, expect, it } from 'vitest';
import { activitySchema, hobbySchema, hobbyStatsSchema, learningSchema, pathSchema, projectSchema, researchSchema, siteSchema } from '../src/content/schemas';
import { MOON_PHASES } from '../src/scene/astro/moon';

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
};

describe('project schema: the demo (PG-1)', () => {
  const project = {
    title: 'AI vs Goldfish',
    summary: 's',
    constellation: 'projects',
    magnitude: 5,
    skyPosition: [0.7, 0.7],
    date: '2025-01',
  };
  const withDemo = (demo: unknown) => projectSchema.safeParse({ ...project, demo });

  it('is optional, and takes a video with a poster, a live URL, or both', () => {
    expect(projectSchema.safeParse(project).success).toBe(true);
    expect(withDemo({ video: '/demos/app.mp4', poster: '/demos/app.avif' }).success).toBe(true);
    expect(withDemo({ url: 'https://example.com' }).success).toBe(true);
    expect(withDemo({ url: '/projects/invoice-codes' }).success).toBe(true);
    expect(withDemo({ video: '/demos/app.webm', url: 'https://example.com' }).success).toBe(true);
  });

  it('takes a place in its section, from 1', () => {
    expect(projectSchema.safeParse({ ...project, order: 1 }).success).toBe(true);
    expect(projectSchema.safeParse({ ...project, order: 0 }).success).toBe(false);
  });

  it.each([
    ['nothing to show', {}],
    ['a video outside public/demos', { video: '/app.mp4' }],
    ['a poster without a video', { url: 'https://example.com', poster: '/demos/app.avif' }],
    ['an http URL', { url: 'http://example.com' }],
    ['a site page with a trailing slash', { url: '/projects/invoice-codes/' }],
    ['another site without https', { url: '//example.com' }],
  ])('rejects %s', (_name, demo) => {
    expect(withDemo(demo).success).toBe(false);
  });
});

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
    ['end not YYYY-MM or present', { end: 'ongoing' }],
  ])('rejects %s', (_name, override) => {
    expect(researchSchema.safeParse({ ...research, ...override }).success).toBe(false);
  });

  it('rejects a missing required field', () => {
    const { context: _context, ...rest } = research;
    expect(researchSchema.safeParse(rest).success).toBe(false);
  });

  it('takes an optional end: a month or present (a date range)', () => {
    expect(researchSchema.safeParse({ ...research, end: '2026-09' }).success).toBe(true);
    expect(researchSchema.safeParse({ ...research, end: 'present' }).success).toBe(true);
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
    // Its summary may be left out, but not empty.
    const { summary: _summary, ...noSummary } = hobby;
    expect(hobbySchema.safeParse(noSummary).success).toBe(true);
    expect(hobbySchema.safeParse({ ...hobby, summary: '' }).success).toBe(false);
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
    // The words are optional.
    expect(activitySchema.safeParse({ ...activity, summary: undefined }).success).toBe(true);
    expect(activitySchema.safeParse(activity).success).toBe(true);
    expect(activitySchema.safeParse({ ...activity, hobby: '' }).success).toBe(false);
    // The day is never published, and a trail is a bare name in src/trails/routes/.
    expect(activitySchema.safeParse({ ...activity, date: '2026-01-05' }).success).toBe(false);
    expect(activitySchema.safeParse({ ...activity, trail: 'mam-tor' }).success).toBe(true);
    expect(activitySchema.safeParse({ ...activity, trail: '../raw/route.gpx' }).success).toBe(false);
  });

  it('takes totals by hobby, all-time and per year (BW-1)', () => {
    const hiking = { count: 7, distanceKm: 108.7, longestKm: 34.4, climbM: 4825, hours: 25.6 };
    const stats = { asOf: '2026-12', hobbies: { hiking }, years: { '2026': { hiking } } };
    expect(hobbyStatsSchema.safeParse(stats).success).toBe(true);
    expect(hobbyStatsSchema.safeParse({ ...stats, asOf: 'December' }).success).toBe(false);
    expect(hobbyStatsSchema.safeParse({ ...stats, years: { latest: { hiking } } }).success).toBe(false);
    expect(hobbyStatsSchema.safeParse({ ...stats, hobbies: { hiking: { ...hiking, count: 0 } } }).success).toBe(false);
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
    contact: { email: 'e', linkedin: 'l', github: 'g' },
    menu: { label: 'Menu', navLabel: 'Site', about: 'About', plainView: 'Plain view', back: 'Back' },
    portrait: { alt: 'a' },
    welcome: { greeting: 'g', heading: 'h', choose: 'c', plain: { title: 'p', text: 't' }, creative: { title: 'c', text: 't' } },
    plain: { title: 't', description: 'd', skip: 's', contents: 'c', back: 'b', activities: 'See {activities}' },
    scene: { alt: 'A night sky over a mountain', unsupported: 'Your browser cannot show the scene' },
    nightPage: { title: 't', description: 'd' },
    skyPage: { title: 't', description: 'd' },
    sky: {
      key: {
        title: 'Key',
        forming: 'f',
      },
      navLabel: 'n',
      readout: {
        place: 'p',
        coordinates: 'c',
        moon: 'moon: {phase}',
        kp: 'Kp {kp}',
        phases: Object.fromEntries(MOON_PHASES.map((p) => [p, p])),
      },
    },
    panel: {
      close: 'Close',
      back: 'Back to',
      present: 'Present',
      links: { report: 'r', code: 'c', slides: 's', live: 'l' },
      demo: { video: 'v', live: 'l' },
      explainer: { fallback: 'f' },
    },
    explainers: {
      compression: {
        slider: 's',
        size: '{times}x',
        axis: 'a',
        method: 'm',
        untested: 'u',
        methods: [
          { name: 'A', kept: [{ times: 2, percent: 98.9 }] },
          { name: 'B', kept: [{ times: 16, percent: 89.7 }] },
        ],
      },
    },
    hobbies: {
      allTime: 'a',
      asOf: 'to {month}',
      inYear: '{distance} in {year}',
      featured: 'f',
      distance: 'd',
      longest: 'l',
      climb: 'c',
      time: 't',
      movingTime: 'm',
      count: { hiking: 'hikes' },
      trail: { alt: '{title}: {figures}' },
    },
    credits: {
      terrain: 'Contains OS data © Crown copyright',
      ground: 'Contains Welsh Government information, Open Government Licence v3.0',
      milkyWay: { text: 'Milky Way, adapted: ESA/Gaia/DPAC', licence: 'CC BY-SA 3.0 IGO', url: 'https://creativecommons.org/licenses/by-sa/3.0/igo/' },
    },
  };

  it('requires the trail copy with its slots, and the terrain credit (BW-2)', () => {
    const withTrail = (t: object) => siteSchema.safeParse({ ...site, hobbies: { ...site.hobbies, trail: { ...site.hobbies.trail, ...t } } }).success;
    expect(withTrail({})).toBe(true);
    expect(withTrail({ alt: 'A trail' })).toBe(false);
    expect(siteSchema.safeParse({ ...site, credits: { ...site.credits, terrain: 'A map' } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, credits: { ...site.credits, ground: 'A scan' } }).success).toBe(false);
    const { licence: _, ...unlicensed } = site.credits.milkyWay;
    expect(siteSchema.safeParse({ ...site, credits: { ...site.credits, milkyWay: unlicensed } }).success).toBe(false);
  });

  it('requires the compression explainer to have a size slot and real percentages (PG-2)', () => {
    const c = site.explainers.compression;
    const withCopy = (t: object) => siteSchema.safeParse({ ...site, explainers: { compression: { ...c, ...t } } }).success;
    expect(withCopy({})).toBe(true);
    expect(withCopy({ size: 'smaller' })).toBe(false);
    expect(withCopy({ methods: [c.methods[0], { name: 'B', kept: [{ times: 2, percent: 921 }] }] })).toBe(false);
    expect(withCopy({ methods: [c.methods[0], { name: 'B', kept: [] }] })).toBe(false);
  });

  it('requires the hobby figures copy, with its slots (BW-1)', () => {
    const withHobbies = (h: object) => siteSchema.safeParse({ ...site, hobbies: { ...site.hobbies, ...h } }).success;
    expect(withHobbies({})).toBe(true);
    expect(withHobbies({ asOf: 'to date' })).toBe(false);
    expect(withHobbies({ inYear: '{distance} this year' })).toBe(false);
    expect(withHobbies({ count: { hiking: '' } })).toBe(false);
  });

  it('requires the key title and the nebula name (SN-6)', () => {
    expect(siteSchema.safeParse({ ...site, sky: { ...site.sky, key: { ...site.sky.key, title: '' } } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, sky: { ...site.sky, key: { ...site.sky.key, forming: '' } } }).success).toBe(false);
  });

  it('requires a name for the keyboard list of stars (SN-5)', () => {
    expect(siteSchema.safeParse(site).success).toBe(true);
    expect(siteSchema.safeParse({ ...site, sky: { ...site.sky, navLabel: '' } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, sky: { key: site.sky.key } }).success).toBe(false);
  });

  it('requires the readout copy (SKY-5): its slots, and a name for every moon phase the scene reports', () => {
    const readout = site.sky.readout;
    const withReadout = (r: unknown) => siteSchema.safeParse({ ...site, sky: { ...site.sky, readout: r } }).success;
    expect(withReadout(readout)).toBe(true);
    expect(withReadout({ ...readout, place: '' })).toBe(false);
    expect(withReadout({ ...readout, coordinates: '' })).toBe(false);
    expect(withReadout({ ...readout, moon: 'the moon' })).toBe(false);
    expect(withReadout({ ...readout, kp: 'Kp' })).toBe(false);
    const { full: _full, ...noFull } = readout.phases;
    expect(withReadout({ ...readout, phases: noFull })).toBe(false);
    // The schema's phase keys are exactly the scene's (src/scene/astro/moon.ts).
    const keys = Object.keys((siteSchema.shape.sky.shape.readout.shape.phases as { shape: object }).shape);
    expect(keys.sort()).toEqual([...MOON_PHASES].sort());
  });

  it('requires the panel copy: close and link labels (SN-3, SN-4)', () => {
    expect(siteSchema.safeParse({ ...site, panel: { ...site.panel, close: '' } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, panel: { ...site.panel, back: '' } }).success).toBe(false);
    const { back: _back, ...noBack } = site.panel;
    expect(siteSchema.safeParse({ ...site, panel: noBack }).success).toBe(false);
    const { slides: _slides, ...links } = site.panel.links;
    expect(siteSchema.safeParse({ ...site, panel: { ...site.panel, links } }).success).toBe(false);
  });

  it('requires the menu copy, with the plain view link (SW-1, PG-4)', () => {
    expect(siteSchema.safeParse({ ...site, menu: { ...site.menu, plainView: '' } }).success).toBe(false);
    const { about: _about, ...menu } = site.menu;
    expect(siteSchema.safeParse({ ...site, menu }).success).toBe(false);
  });

  it('requires the plain view copy and the contact labels (PG-4, PG-6)', () => {
    const { plain: _plain, ...withoutPlain } = site;
    expect(siteSchema.safeParse(withoutPlain).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, plain: { ...site.plain, back: '' } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, plain: { ...site.plain, activities: 'See' } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, contact: { ...site.contact, github: '' } }).success).toBe(false);
  });

  it('requires the demo and explainer copy (PG-1, PG-2)', () => {
    expect(siteSchema.safeParse({ ...site, panel: { ...site.panel, demo: { video: 'v', live: '' } } }).success).toBe(false);
    expect(siteSchema.safeParse({ ...site, panel: { ...site.panel, explainer: { label: 'l' } } }).success).toBe(false);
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
