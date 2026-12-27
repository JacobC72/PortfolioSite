/**
 * The content layer of the sky (LU-3; SN-1 builds on it in phase 3): constellations from
 * sky.yaml and one star per content entry, laid out in the camera's sky region (SKY-2).
 * Positions are fractions of that region: x left to right, y top to bottom. Pure, so it runs at
 * build time and in tests.
 */
import type { Constellation } from '../content/schemas';

export interface SkyEntry {
  /** Collection entry id, e.g. "multimodal-rag". */
  id: string;
  title: string;
  /** One line for the star's label (SN-2). */
  summary: string;
  /** The item's own page (SN-3, PG-3), e.g. "/research/multimodal-rag". */
  href: string;
  /** Its section, which also sets its colour (SN-6). */
  constellation: string;
  status: 'shipped' | 'forming';
  magnitude: number;
  skyPosition: readonly [number, number];
  /** YYYY-MM; orders the default lines. Hobbies have none (their lines are in sky.yaml). */
  date?: string | undefined;
}

export interface SkyStar {
  id: string;
  title: string;
  summary: string;
  href: string;
  constellation: string;
  status: 'shipped' | 'forming';
  magnitude: number;
  x: number;
  y: number;
}

/** The URL of an item's page: its collection, then its id. */
export function itemHref(collection: string, id: string): string {
  return `/${collection}/${id}`;
}

/** The URL of a featured activity's page, under its hobby's (BW-2). It has no star: the stage glides
 * to the page above it, the hobby. */
export function activityHref(hobby: string, id: string): string {
  return `${itemHref('hobbies', hobby)}/${id}`;
}

/** The URL of a section's page, which covers everything in its constellation. */
export function sectionHref(constellation: string): string {
  return `/${constellation}`;
}

/** What layout needs from a Path stop (src/content/path). */
export interface PathStop {
  id: string;
  organisation: string;
  role: string;
  start: string;
  minor: boolean;
}

/** Magnitudes of Path's stars: main stops bright, minor ones (societies, short courses) faint. */
export const PATH_MAGNITUDE = { main: 2, minor: 4 } as const;
/**
 * Path's line in its box, after Aries: a long gentle rise, then a hook down at the
 * end. The stops are spread evenly along it, so a new one keeps the shape.
 */
const PATH_SHAPE = [
  [0, 0.5],
  [0.3, 0.2],
  [0.58, 0.02],
  [0.8, 0.14],
  [0.93, 0.5],
  [1, 1],
] as const;

/** The point a fraction `t` of the way along PATH_SHAPE. */
function pathPoint(t: number): [number, number] {
  const at = t * (PATH_SHAPE.length - 1);
  const i = Math.min(PATH_SHAPE.length - 2, Math.floor(at));
  const [a, b] = [PATH_SHAPE[i] ?? PATH_SHAPE[0], PATH_SHAPE[i + 1] ?? PATH_SHAPE[0]];
  return [a[0] + (b[0] - a[0]) * (at - i), a[1] + (b[1] - a[1]) * (at - i)];
}

/**
 * SN-7: Path as its own constellation. Path stops have no sky fields, so they are placed here:
 * left to right by start date, spread along the shape of Aries. The
 * default date-order lines then join them as one route.
 */
export function pathEntries(stops: readonly PathStop[]): SkyEntry[] {
  const sorted = [...stops].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  return sorted.map((s, i) => ({
    id: s.id,
    title: s.organisation,
    summary: s.role,
    href: itemHref('path', s.id),
    constellation: 'path',
    status: 'shipped',
    magnitude: s.minor ? PATH_MAGNITUDE.minor : PATH_MAGNITUDE.main,
    skyPosition: sorted.length === 1 ? [0.5, 0.5] : pathPoint(i / (sorted.length - 1)),
    date: s.start,
  }));
}

export interface SkyLine {
  constellation: string;
  from: string;
  to: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SkyLabel {
  /** The constellation (section) id. */
  id: string;
  label: string;
  /** One line about the section, shown when the name is hovered (SN-2). */
  description: string;
  /** Its section page; clicking the name opens it. */
  href: string;
  x: number;
  y: number;
}

export interface SkyLayout {
  stars: SkyStar[];
  lines: SkyLine[];
  labels: SkyLabel[];
}

/** Gap between a constellation's box and its label above it, as a fraction of the sky region. */
const LABEL_GAP = 0.04;

/**
 * Lays out every visible constellation that has stars. A constellation's stars sit inside its
 * box (anchor ± size / 2) at their skyPosition. Lines come from sky.yaml, or join the stars in
 * date order. Unknown ids in sky.yaml's lines fail the build, so a typo never ships.
 */
export function layoutSky(constellations: Record<string, Constellation>, entries: readonly SkyEntry[]): SkyLayout {
  const layout: SkyLayout = { stars: [], lines: [], labels: [] };
  for (const [id, c] of Object.entries(constellations)) {
    if (c.hidden) continue;
    const members = entries
      .filter((e) => e.constellation === id)
      .map(
        (e): SkyStar => ({
          id: e.id,
          title: e.title,
          summary: e.summary,
          href: e.href,
          constellation: id,
          status: e.status,
          magnitude: e.magnitude,
          x: c.anchor[0] + (e.skyPosition[0] - 0.5) * c.size[0],
          y: c.anchor[1] + (e.skyPosition[1] - 0.5) * c.size[1],
        }),
      );
    if (members.length === 0) continue;
    layout.stars.push(...members);

    const byId = new Map(members.map((s) => [s.id, s]));
    const pairs: [string, string][] =
      c.lines ??
      [...entries.filter((e) => e.constellation === id)]
        .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.id.localeCompare(b.id))
        .map((e) => e.id)
        .flatMap((sid, i, ids) => (i === 0 ? [] : [[ids[i - 1] ?? sid, sid] as [string, string]]));
    for (const [from, to] of pairs) {
      const a = byId.get(from);
      const b = byId.get(to);
      if (!a || !b) throw new Error(`sky.yaml: constellation "${id}" joins unknown star "${a ? to : from}"`);
      layout.lines.push({ constellation: id, from, to, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }

    layout.labels.push({ id, label: c.label, description: c.description, href: sectionHref(id), x: c.anchor[0], y: c.anchor[1] - c.size[1] / 2 - LABEL_GAP });
  }
  return layout;
}
