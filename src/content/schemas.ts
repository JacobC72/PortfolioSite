/**
 * Content schemas.
 *
 * Kept free of Astro runtime imports other than zod, so Vitest can test them
 * directly. src/content.config.ts wires them to the collections.
 * A schema failure fails the build, so a broken content file never ships.
 */
import { z } from 'astro/zod';

/** The visible placeholder token. A production check fails if any remain. */
export const PLACEHOLDER = '[Placeholder]';

/** Year and month, e.g. 2026-04. YAML keeps this as a string. */
const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM, e.g. 2026-04');

/** An https URL, an empty string (link not available yet), or a placeholder. */
const linkOrEmpty = z.union([
  z.literal(''),
  z.literal(PLACEHOLDER),
  z.string().regex(/^https:\/\/\S+$/, 'Links must be https URLs'),
]);

/** A position within a constellation's box, each axis 0 to 1. */
const unitPoint = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);

const metric = z.object({ label: z.string().min(1), value: z.string().min(1) });

/** The site's sections, one constellation each, in the key's order; a star's colour is its section's
 * (SN-6). Each id is also its collection's name and its section page's URL, e.g. /hobbies. */
export const constellationIds = ['research', 'projects', 'hobbies', 'path', 'learning', 'writing'] as const;
export const constellationId = z.enum(constellationIds);
export type ConstellationId = (typeof constellationIds)[number];

/** Fields every star in the sky shares (SN-1). */
const star = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  constellation: constellationId,
  /** shipped = a star; forming = a nebula (work in progress). */
  status: z.enum(['shipped', 'forming']).default('shipped'),
  /** 1 = brightest, 5 = faintest. */
  magnitude: z.number().int().min(1).max(5),
  skyPosition: unitPoint,
  date: yearMonth,
  tags: z.array(z.string().min(1)).default([]),
});

export const researchSchema = star.extend({
  constellation: z.literal('research'),
  /** e.g. "Statistical NLP, UCL". */
  context: z.string().min(1),
  /** Two or three headline results, shown as large figures. */
  metrics: z.array(metric).max(3).default([]),
  links: z
    .object({ report: linkOrEmpty.default(''), code: linkOrEmpty.default(''), slides: linkOrEmpty.default('') })
    .default({ report: '', code: '', slides: '' }),
  /** Optional React explainer component name (PG-2). */
  explainer: z.string().min(1).optional(),
});

export const projectSchema = star.extend({
  constellation: z.literal('projects'),
  context: z.string().min(1).optional(),
  metrics: z.array(metric).max(3).default([]),
  links: z.object({ code: linkOrEmpty.default(''), live: linkOrEmpty.default('') }).default({ code: '', live: '' }),
  explainer: z.string().min(1).optional(),
});

/** A hobby (Hiking, Running, Cycling, Swimming, Spanish): a star of its own, undated. Its stats
 * and past activities come in phase 6. */
export const hobbySchema = star.omit({ date: true }).extend({
  constellation: z.literal('hobbies'),
});

/** A course: a star in Learning. */
export const learningSchema = star.extend({
  constellation: z.literal('learning'),
  /** Who runs it, e.g. "WorldQuant University". */
  context: z.string().min(1),
  highlights: z.array(z.string().min(1)).default([]),
});

/** One hike, run, ride or swim, inside a hobby (shown on the Hobbies page in phase 6, not a star). */
export const activitySchema = z.object({
  title: z.string().min(1),
  summary: z.string().min(1),
  /** The hobby's entry id, e.g. "hiking". A content test checks that it exists. */
  hobby: z.string().min(1),
  date: yearMonth,
  /** GPX or FIT file name next to the entry; processed at build time (BW-1, phase 6). */
  track: z.string().regex(/\.(gpx|fit)$/i).optional(),
  stats: z
    .object({
      distanceKm: z.number().positive().optional(),
      elevationM: z.number().nonnegative().optional(),
      time: z.string().min(1).optional(),
    })
    .default({}),
  photo: z.string().min(1).optional(),
});

export const writingSchema = star.extend({
  constellation: z.literal('writing'),
  draft: z.boolean().default(true),
});

/** One stop on the Path timeline (education or experience). */
export const pathSchema = z
  .object({
    organisation: z.string().min(1),
    role: z.string().min(1),
    type: z.enum(['education', 'experience', 'additional']),
    start: yearMonth,
    end: z.union([yearMonth, z.literal('present')]).optional(),
    /** Grades and highlights shown at this stop. */
    highlights: z.array(z.string().min(1)).default([]),
    /** Minor stops are drawn smaller. */
    minor: z.boolean().default(false),
  })
  .refine((p) => p.end === undefined || p.end === 'present' || p.end >= p.start, {
    message: 'end must not be before start',
    path: ['end'],
  });

/** Site-wide copy: every visible string outside a content entry lives here. */
export const siteSchema = z.object({
  name: z.string().min(1),
  oneLiner: z.string().min(1),
  /** SEO description for the home page. */
  description: z.string().min(1),
  url: z.string().regex(/^https:\/\/\S+$/),
  /** The landing's signpost (LS-6) and the look-up controls (LU-1, LU-2). */
  marker: z.object({
    lookUp: z.string().min(1),
    /** The button that returns from the sky to the ground, for touch and keyboard users. */
    lookDown: z.string().min(1),
    downloadCv: z.string().min(1),
    getInTouch: z.string().min(1),
    scrollPrompt: z.string().min(1),
    swipePrompt: z.string().min(1),
  }),
  links: z.object({
    email: z.email(),
    linkedin: linkOrEmpty,
    github: linkOrEmpty,
  }),
  plainViewLabel: z.string().min(1),
  /** Text for the 3D scene (the canvas never renders text itself). */
  scene: z.object({
    /** Text alternative for the canvas, read by screen readers. */
    alt: z.string().min(1),
    /** Shown when the browser has neither WebGPU nor WebGL 2. */
    unsupported: z.string().min(1),
  }),
  /** The /sky route: the landing, already looking up. */
  skyPage: z.object({ title: z.string().min(1), description: z.string().min(1) }),
  sky: z.object({
    /** SN-6: the corner key that explains the star colours: one per section, named by its
     * constellation's label (sky.yaml), plus the nebula. */
    key: z.object({
      title: z.string().min(1),
      /** The nebula (status: forming). */
      forming: z.string().min(1),
    }),
    /** SN-5: the name of the visually hidden list that reaches every star by keyboard. */
    navLabel: z.string().min(1),
  }),
  /** The glass panel an item opens in (SN-3). */
  panel: z.object({
    close: z.string().min(1),
    /** End of an open-ended Path stop's dates. */
    present: z.string().min(1),
    links: z.object({
      report: z.string().min(1),
      code: z.string().min(1),
      slides: z.string().min(1),
      live: z.string().min(1),
    }),
  }),
});

/** One constellation in the content layer of the sky (SN-1, SN-7). */
export const constellationSchema = z.object({
  label: z.string().min(1),
  description: z.string().min(1),
  /** Centre of the constellation's box in the sky region, 0 to 1. */
  anchor: unitPoint,
  /** Width and height of the box, as a fraction of the sky region. */
  size: unitPoint,
  /** Pairs of entry ids to join. Omit to join stars in date order. */
  lines: z.array(z.tuple([z.string(), z.string()])).optional(),
  /** Hidden constellations are not drawn (Writing, until the first post). */
  hidden: z.boolean().default(false),
});

export type Site = z.infer<typeof siteSchema>;
export type Constellation = z.infer<typeof constellationSchema>;
