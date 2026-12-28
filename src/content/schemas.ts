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
  /** When it started, or when it was done if it has no end. */
  date: yearMonth,
  /** When it finished, for work that ran over months: shown as "date – end". Work in progress
   * (status forming) without an end shows as "date – Present". */
  end: z.union([yearMonth, z.literal('present')]).optional(),
  tags: z.array(z.string().min(1)).default([]),
  /** Its place in its section's lists, 1 first. Items without one follow, newest first. */
  order: z.number().int().positive().optional(),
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
});

/** A build's demo, shown at the top of its page: a short video (a file in
 * public/demos/, with an optional poster still) or a live demo's URL (https, or a page of this site
 * such as /projects/invoice-codes), or both. */
const demo = z
  .object({
    video: z.string().regex(/^\/demos\/[\w-]+\.(mp4|webm)$/, 'A video in public/demos/, e.g. /demos/app.mp4').optional(),
    poster: z.string().regex(/^\/demos\/[\w-]+\.(avif|webp|jpg|png)$/, 'A still in public/demos/').optional(),
    url: z.string().regex(/^(https:\/\/\S+|(\/[\w-]+)+)$/, 'An https URL, or a page of this site with no trailing slash').optional(),
  })
  .refine((d) => d.video !== undefined || d.url !== undefined, { message: 'A demo needs a video or a url' })
  .refine((d) => d.poster === undefined || d.video !== undefined, { message: 'A poster belongs to a video', path: ['poster'] });

export const projectSchema = star.extend({
  constellation: z.literal('projects'),
  context: z.string().min(1).optional(),
  metrics: z.array(metric).max(3).default([]),
  links: z.object({ code: linkOrEmpty.default(''), live: linkOrEmpty.default('') }).default({ code: '', live: '' }),
  demo: demo.optional(),
});

/** A hobby (Hiking, Running, Cycling, Swimming, Spanish): a star of its own, undated. Its figures
 * are in hobby-stats.json and its featured activities in activities/ (BW-1). */
export const hobbySchema = star.omit({ date: true, end: true }).extend({
  /** Optional: without one the page is its figures and its activities. */
  summary: z.string().min(1).optional(),
  constellation: z.literal('hobbies'),
});

/** A course: a star in Learning. */
export const learningSchema = star.extend({
  constellation: z.literal('learning'),
  /** Who runs it, e.g. "WorldQuant University". */
  context: z.string().min(1),
  highlights: z.array(z.string().min(1)).default([]),
});

/** One hobby's totals over some period (BW-1). */
const hobbyTotals = z.object({
  count: z.number().int().positive(),
  distanceKm: z.number().nonnegative(),
  longestKm: z.number().nonnegative(),
  climbM: z.number().nonnegative(),
  hours: z.number().nonnegative(),
});

/** src/content/hobby-stats.json, written by `npm run data:hobbies -- --write` (BW-1): totals by
 * hobby id, all-time and per year. A hobby with no figures (Spanish) is left out. */
export const hobbyStatsSchema = z.object({
  /** The month of the latest activity counted. */
  asOf: yearMonth,
  hobbies: z.record(z.string(), hobbyTotals),
  years: z.record(z.string().regex(/^\d{4}$/), z.record(z.string(), hobbyTotals)),
});

/** One featured hike, run, ride or swim, inside a hobby: a page of its own, not a star (BW-2). */
export const activitySchema = z.object({
  title: z.string().min(1),
  /** Optional: without one the page is its figures and its trail. */
  summary: z.string().min(1).optional(),
  /** The hobby's entry id, e.g. "hiking". A content test checks that it exists. */
  hobby: z.string().min(1),
  /** The month only: the day is never published. */
  date: yearMonth,
  /** Its trail in src/trails/routes/, without ".json". A content test checks that it exists. */
  trail: z.string().regex(/^[\w-]+$/, 'The name of a file in src/trails/routes/, without .json').optional(),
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

/** The About page (/about): a short bio in the MDX body. Not a star; reached from the menu. */
export const aboutSchema = z.object({
  title: z.string().min(1),
  /** One line under the title, and the page's description for search. */
  summary: z.string().min(1),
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
  /** A line under the name on the sign and the plain view; empty shows none. */
  oneLiner: z.string().default(''),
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
  /** Labels for the contact links (PG-6), shown on About and in the plain view. */
  contact: z.object({
    email: z.string().min(1),
    linkedin: z.string().min(1),
    github: z.string().min(1),
  }),
  /** SW-1: the corner menu on every sky route, with the always-visible plain view link (PG-4). */
  menu: z.object({
    /** The disclosure's button. */
    label: z.string().min(1),
    /** The navigation landmark's name, for screen readers. */
    navLabel: z.string().min(1),
    about: z.string().min(1),
    plainView: z.string().min(1),
    /** The link back to the opening page. */
    back: z.string().min(1),
  }),
  /** The opening page: a choice of two views, each a box with a title and a line. */
  welcome: z.object({
    /** The page's main heading, over the welcome line. */
    greeting: z.string().min(1),
    heading: z.string().min(1),
    choose: z.string().min(1),
    plain: z.object({ title: z.string().min(1), text: z.string().min(1) }),
    creative: z.object({ title: z.string().min(1), text: z.string().min(1) }),
  }),
  /** The text alternative of the portrait on the opening page and the plain view. */
  portrait: z.object({ alt: z.string().min(1) }),
  /** PG-4: the plain view, /plain: the whole site in tabs, with no 3D. */
  plain: z.object({
    title: z.string().min(1),
    description: z.string().min(1),
    /** The skip link to the first section. */
    skip: z.string().min(1),
    /** The tabs' name, for screen readers. */
    contents: z.string().min(1),
    /** The link back to the opening page. */
    back: z.string().min(1),
    /** The drop-down over a hobby's activities. */
    activities: z.string().includes('{activities}'),
  }),
  /** The credit the OS terrain's licence asks for: under each trail, and at the foot of /plain. */
  credits: z.object({
    terrain: z.string().includes('OS data').includes('Crown copyright'),
    /** The laser scans the scene's ground is drawn from. */
    ground: z.string().includes('Welsh Government').includes('Open Government Licence'),
    /** CC BY-SA asks for the makers, the licence and its link, and that changes are said. */
    milkyWay: z.object({ text: z.string().includes('ESA/Gaia/DPAC').includes('adapted'), licence: z.string().min(1), url: z.url() }),
  }),
  /** Text for the 3D scene (the canvas never renders text itself). */
  scene: z.object({
    /** Text alternative for the canvas, read by screen readers. */
    alt: z.string().min(1),
    /** Shown when the browser has neither WebGPU nor WebGL 2. */
    unsupported: z.string().min(1),
  }),
  /** The /night route: Creative View, on the ground. */
  nightPage: z.object({ title: z.string().min(1), description: z.string().min(1) }),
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
    /** SKY-5: the readout on the ground view: the place and its coordinates, tonight's moon and Kp (no date). */
    readout: z.object({
      place: z.string().min(1),
      /** Where the camera stands, as shown (latitude and longitude). */
      coordinates: z.string().min(1),
      /** Tonight's moon; `{phase}` is replaced by one of the phase names below. */
      moon: z.string().includes('{phase}'),
      /** The Kp index; `{kp}` is replaced by the rounded value. */
      kp: z.string().includes('{kp}'),
      /** One name per phase key (the same keys as MOON_PHASES in src/scene/astro/moon.ts; a test checks). */
      phases: z.object({
        new: z.string().min(1),
        'waxing-crescent': z.string().min(1),
        'first-quarter': z.string().min(1),
        'waxing-gibbous': z.string().min(1),
        full: z.string().min(1),
        'waning-gibbous': z.string().min(1),
        'last-quarter': z.string().min(1),
        'waning-crescent': z.string().min(1),
      }),
    }),
  }),
  /** The glass panel an item opens in (SN-3). */
  panel: z.object({
    close: z.string().min(1),
    /** An item page's link back to its section page, before the section's name ("Back to"). */
    back: z.string().min(1),
    /** End of an open-ended Path stop's dates. */
    present: z.string().min(1),
    links: z.object({
      report: z.string().min(1),
      code: z.string().min(1),
      slides: z.string().min(1),
      live: z.string().min(1),
    }),
    /** A build's demo (PG-1): the video's accessible name, and the link to a live demo. */
    demo: z.object({ video: z.string().min(1), live: z.string().min(1) }),
    /** The note under a research page's interactive explainer without JavaScript (PG-2). */
    explainer: z.object({ fallback: z.string().min(1) }),
  }),
  /** The figures on the Hobbies pages (BW-1); the numbers are in hobby-stats.json. */
  hobbies: z.object({
    allTime: z.string().min(1),
    /** When the figures run to; `{month}` is replaced. */
    asOf: z.string().includes('{month}'),
    /** The newest year's distance on a hobby's card. */
    inYear: z.string().includes('{distance}').includes('{year}'),
    /** The heading over a hobby's activities. */
    featured: z.string().min(1),
    distance: z.string().min(1),
    longest: z.string().min(1),
    climb: z.string().min(1),
    time: z.string().min(1),
    /** An activity's time: Strava's moving time, without the stops. */
    movingTime: z.string().min(1),
    /** What each hobby counts, by hobby id, e.g. "hikes". */
    count: z.record(z.string(), z.string().min(1)),
    /** An activity's map (BW-2). */
    trail: z.object({
      /** The still's text alternative: the activity's title and figures. */
      alt: z.string().includes('{title}').includes('{figures}'),
    }),
  }),
  /** The interactive explainers' words and numbers (PG-2). */
  explainers: z.object({
    /** How much search quality each way of shrinking the storage keeps (dissertation, Table 5.5). */
    compression: z.object({
      slider: z.string().min(1),
      /** `{times}` is replaced by how many times smaller. */
      size: z.string().includes('{times}'),
      axis: z.string().min(1),
      /** The heading over the methods' names in the plain view's table. */
      method: z.string().min(1),
      untested: z.string().min(1),
      methods: z
        .array(
          z.object({
            name: z.string().min(1),
            kept: z.array(z.object({ times: z.number().int().min(2), percent: z.number().min(0).max(101) })).min(1),
          }),
        )
        .min(2),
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
export type HobbyStats = z.infer<typeof hobbyStatsSchema>;
export type Constellation = z.infer<typeof constellationSchema>;
