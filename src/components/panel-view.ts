/**
 * What a page shows, whatever it is (an item, an activity, a section, About), as plain data: title, meta,
 * summary, figures, highlights, a section's entries, tags and links. Shared by the glass panel
 * (Panel.astro) and the plain view (/plain), so both read the same content the same way.
 */
import { readFileSync } from 'node:fs';
import { mapRoute, type MapFrame, type MapRoute, type Trail } from '../trails/map';
import maps from '../trails/maps.json';
import type { Site } from '../content/schemas';
import { PLACEHOLDER } from '../content/schemas';
import { itemText, type Activity, type Item, type Section } from '../sky/content';
import { activityHref, itemHref } from '../sky/layout';
import { formatKm, formatM, hobbyCard, hobbyFigures, type FigureGroup } from './hobby-figures';

/** One item on a section's page (an overview card, a timeline stop or a list row). */
export interface Entry {
  title: string;
  summary: string;
  href: string;
  /** Context or role, and the date or dates. */
  context?: string | undefined;
  when?: string | undefined;
  /** The item's first headline figure. */
  figure?: { label: string; value: string } | undefined;
  /** A line under the figure: a hobby's distance this year. */
  note?: string | undefined;
  tags: string[];
  /** A nebula: work still in progress. */
  forming: boolean;
}

/** An activity's route on its map (BW-2), drawn by TrailMap.astro. */
export interface TrailFigure {
  /** Its pictures in public/trails/: <name>-day.webp and <name>-night.webp. */
  name: string;
  alt: string;
  credit: string;
  route: MapRoute;
}

/** The route placed on its map, at build time: the page gets only the drawn line. */
function routeOf(name: string): MapRoute {
  const frame = (maps as Record<string, MapFrame>)[name];
  if (!frame) throw new Error(`No map for the trail "${name}": python scripts/data/maps.py ${name} day (then night)`);
  return mapRoute(JSON.parse(readFileSync(`src/trails/routes/${name}.json`, 'utf8')) as Trail, frame);
}

export interface PageView {
  title: string;
  context?: string | undefined;
  when?: string | undefined;
  summary?: string | undefined;
  /** A build's demo, shown first (PG-1): a video with its accessible name, and/or a live link. */
  demo?: { video?: string | undefined; poster?: string | undefined; videoLabel: string; live?: { label: string; href: string }; links?: { label: string; href: string }[] } | undefined;
  metrics: { label: string; value: string }[];
  /** A hobby's figures in titled groups (all time, this year), and when they run to (BW-1). */
  figureGroups?: FigureGroup[];
  figuresNote?: string;
  trail?: TrailFigure;
  highlights: string[];
  tags: string[];
  links: { label: string; href: string; download?: boolean }[];
  /** A section's items or a hobby's activities, and how they are laid out: cards, or a timeline
   * (Path). */
  entries: Entry[];
  layout?: 'cards' | 'timeline';
  /** A heading over the entries, where the page has more than them (a hobby's activities). */
  entriesTitle?: string;
  /** The mark on a card for work in progress (the key's nebula name). */
  formingLabel?: string;
}

const month = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
export const formatMonth = (ym: string) => month.format(new Date(`${ym}-01T00:00:00Z`));

/** Links not yet available are '' or a placeholder; they are left out. */
export const realLinks = (pairs: [string, string][]) =>
  pairs.filter(([, href]) => href !== '' && href !== PLACEHOLDER).map(([label, href]) => ({ label, href }));

const empty = { metrics: [], highlights: [], tags: [], links: [], entries: [] };

export function itemView(site: Site, i: Item): PageView {
  const copy = site.panel;
  switch (i.collection) {
    case 'path': {
      const d = i.entry.data;
      return { ...empty, title: d.organisation, context: d.role, when: pathDates(site, d), highlights: d.highlights };
    }
    case 'research': {
      const d = i.entry.data;
      return {
        ...base(d, itemDates(site, i)),
        context: d.context,
        metrics: d.metrics,
        links: realLinks([
          [copy.links.report, d.links.report],
          [copy.links.code, d.links.code],
          [copy.links.slides, d.links.slides],
        ]),
      };
    }
    case 'projects': {
      const d = i.entry.data;
      return {
        ...base(d, itemDates(site, i)),
        context: d.context,
        demo: d.demo && {
          video: d.demo.video,
          poster: d.demo.poster,
          videoLabel: `${copy.demo.video}: ${d.title}`,
          ...(d.demo.url ? { live: { label: copy.demo.live, href: d.demo.url } } : {}),
        },
        metrics: d.metrics,
        links: realLinks([
          [copy.links.code, d.links.code],
          [copy.links.live, d.links.live],
        ]),
      };
    }
    case 'learning': {
      const d = i.entry.data;
      return { ...base(d, itemDates(site, i)), context: d.context, highlights: d.highlights };
    }
    case 'hobbies': {
      const figureGroups = hobbyFigures(site.hobbies, i.stats, i.entry.id);
      return {
        ...base(i.entry.data),
        figureGroups,
        ...(figureGroups.length > 0 ? { figuresNote: site.hobbies.asOf.replace('{month}', formatMonth(i.stats.asOf)) } : {}),
        entries: i.activities.map((entry) => activityEntry(site, { entry, hobby: i.entry })),
        layout: 'cards',
        entriesTitle: site.hobbies.featured,
      };
    }
    case 'writing':
      return base(i.entry.data, itemDates(site, i));
  }
}

/** A featured activity's page (BW-2): its hobby and month, then distance, climb and time. */
export function activityView(site: Site, a: Activity): PageView {
  const { title, summary, date, stats, trail } = a.entry.data;
  const copy = site.hobbies;
  const metrics = [
    ...(stats.distanceKm === undefined ? [] : [{ label: copy.distance, value: formatKm(stats.distanceKm) }]),
    ...(stats.elevationM === undefined ? [] : [{ label: copy.climb, value: formatM(stats.elevationM) }]),
    ...(stats.time === undefined ? [] : [{ label: copy.movingTime, value: stats.time }]),
  ];
  const figures = metrics.map((m) => `${m.label} ${m.value}`).join(', ');
  return {
    ...empty,
    title,
    summary,
    context: a.hobby.data.title,
    when: formatMonth(date),
    metrics,
    ...(trail === undefined
      ? {}
      : {
          trail: {
            name: trail,
            alt: copy.trail.alt.replace('{title}', title).replace('{figures}', figures),
            credit: site.credits.terrain,
            route: routeOf(trail),
          },
        }),
  };
}

/** An activity page's description for search and shares: its summary, else its hobby, month and figures. */
export function activityDescription(site: Site, a: Activity): string {
  const v = activityView(site, a);
  return v.summary ?? `${v.context}, ${v.when}: ${v.metrics.map((m) => `${m.label} ${m.value}`).join(', ')}`;
}

/** An item page's description for search and shares: its summary, else its name and first figures (a hobby). */
export function itemDescription(site: Site, i: Item): string {
  const { title, summary } = itemText(i);
  if (summary !== '') return summary;
  const figures = itemView(site, i).figureGroups?.[0]?.metrics ?? [];
  return [title, figures.map((m) => `${m.value} ${m.label}`).join(', ')].filter(Boolean).join(': ');
}

/** An activity as a card on its hobby's page. */
function activityEntry(site: Site, a: Activity): Entry {
  const v = activityView(site, a);
  return { title: v.title, summary: a.entry.data.summary ?? '', href: activityHref(a.hobby.id, a.entry.id), when: v.when, figure: v.metrics[0], tags: [], forming: false };
}

function base(d: { title: string; summary?: string | undefined; tags: string[] }, when?: string): PageView {
  return { ...empty, title: d.title, when, summary: d.summary, tags: d.tags };
}

/** A Path stop's dates: "Sept 2025 – Sept 2026", "… – Present", or the start alone. */
function pathDates(site: Site, d: { start: string; end?: string | undefined }): string {
  const end = d.end === undefined ? undefined : d.end === 'present' ? site.panel.present : formatMonth(d.end);
  return end === undefined ? formatMonth(d.start) : `${formatMonth(d.start)} – ${end}`;
}

/** An item's dates as shown: a range when it has an end or is still in progress ("Nov 2026 –
 * Present"), else its month. Hobbies have none. */
export function itemDates(site: Site, i: Item): string | undefined {
  if (i.collection === 'path') return pathDates(site, i.entry.data);
  if (i.collection === 'hobbies') return undefined;
  const d = i.entry.data;
  return pathDates(site, { start: d.date, end: d.end ?? (d.status === 'forming' ? 'present' : undefined) });
}

/** The line under a star's title in its sky label (SN-2): a research item's context and every
 * dated item's dates. */
export function itemMeta(site: Site, i: Item): string | undefined {
  const parts = [i.collection === 'research' ? i.entry.data.context : undefined, itemDates(site, i)];
  const line = parts.filter((p) => p !== undefined && p !== '').join(' · ');
  return line === '' ? undefined : line;
}

/** An item as an entry on its section's page. */
export function entryOf(site: Site, i: Item): Entry {
  const href = itemHref(i.collection, i.entry.id);
  if (i.collection === 'path') {
    const d = i.entry.data;
    return { title: d.organisation, summary: d.highlights[0] ?? '', href, context: d.role, when: pathDates(site, d), tags: [], forming: false };
  }
  const v = itemView(site, i);
  const d = i.entry.data;
  const top = i.collection === 'hobbies' ? hobbyCard(site.hobbies, i.stats, i.entry.id) : { figure: v.metrics[0] };
  return { ...itemText(i), href, context: v.context, when: v.when, ...top, tags: v.tags.slice(0, 3), forming: d.status === 'forming' };
}

export function sectionView(site: Site, s: Section): PageView {
  return {
    ...empty,
    title: s.label,
    summary: s.description,
    entries: s.items.map((i) => entryOf(site, i)),
    layout: s.id === 'path' ? 'timeline' : 'cards',
    formingLabel: site.sky.key.forming,
  };
}

/** About (PG-6): the bio's title and line, then email, LinkedIn, GitHub (once real) and the CV (PG-5). */
export function aboutView(site: Site, about: { title: string; summary: string }): PageView {
  return {
    ...empty,
    title: about.title,
    summary: about.summary,
    links: [...contactLinks(site), { label: site.marker.downloadCv, href: '/cv.pdf', download: true }],
  };
}

/** Email, LinkedIn and GitHub, leaving out the ones not available yet. */
export function contactLinks(site: Site): PageView['links'] {
  return realLinks([
    [site.contact.email, `mailto:${site.links.email}`],
    [site.contact.linkedin, site.links.linkedin],
    [site.contact.github, site.links.github],
  ]);
}
