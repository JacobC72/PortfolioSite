/**
 * Loads every item that has a star and a page (Research, Personal projects, Hobbies, Learning,
 * published Writing and the Path stops) and the sections they belong to. Shared by the sky layer,
 * the key, the item routes and the section routes, so a star, its page and its section's list
 * always come from the same list. Astro-only (astro:content); the pure layout is in layout.ts.
 */
import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { constellationIds, type Constellation, type ConstellationId, type HobbyStats } from '../content/schemas';
import { itemHref, layoutSky, pathEntries, type SkyEntry, type SkyLayout } from './layout';

export type ItemCollection = ConstellationId;

export type Item =
  | { collection: 'research'; entry: CollectionEntry<'research'> }
  | { collection: 'projects'; entry: CollectionEntry<'projects'> }
  /** A hobby comes with the figures file (BW-1) and its featured activities, newest first. */
  | { collection: 'hobbies'; entry: CollectionEntry<'hobbies'>; stats: HobbyStats; activities: CollectionEntry<'activities'>[] }
  | { collection: 'learning'; entry: CollectionEntry<'learning'> }
  | { collection: 'writing'; entry: CollectionEntry<'writing'> }
  | { collection: 'path'; entry: CollectionEntry<'path'> };

/** A featured activity and the hobby it belongs to: a page with no star of its own (BW-2). */
export interface Activity {
  entry: CollectionEntry<'activities'>;
  hobby: CollectionEntry<'hobbies'>;
}

/** A constellation shown in the sky, with its items: what its section page lists. */
export interface Section {
  id: ConstellationId;
  label: string;
  description: string;
  items: Item[];
}

// Every page renders the sky, so a build reads each list once and shares it. The dev server
// re-reads every time, so content edits show up.
let items: Promise<Item[]> | undefined;
let sky: Promise<SkyLayout> | undefined;
let sections: Promise<Section[]> | undefined;

const cached = <T>(read: () => Promise<T>, get: () => Promise<T> | undefined, set: (p: Promise<T>) => Promise<T>) =>
  import.meta.env.PROD ? (get() ?? set(read())) : read();

/** Every item with a page. Writing drafts are left out: no star, no page. */
export function loadItems(): Promise<Item[]> {
  return cached(readItems, () => items, (p) => (items = p));
}

/** The sky's stars, lines and constellation names, from content. */
export function loadSky(): Promise<SkyLayout> {
  return cached(readSky, () => sky, (p) => (sky = p));
}

/** The sections in the sky (visible constellations with at least one item), in order. */
export function loadSections(): Promise<Section[]> {
  return cached(readSections, () => sections, (p) => (sections = p));
}

/** Every featured activity, by hobby. */
export async function loadActivities(): Promise<Activity[]> {
  return (await loadItems()).flatMap((i) => (i.collection === 'hobbies' ? i.activities.map((entry) => ({ entry, hobby: i.entry })) : []));
}

/** An item's title and one-line summary, whatever its collection (empty for a hobby without one). */
export function itemText(item: Item): { title: string; summary: string } {
  if (item.collection === 'path') return { title: item.entry.data.organisation, summary: item.entry.data.role };
  return { title: item.entry.data.title, summary: item.entry.data.summary ?? '' };
}

/** An item's date (YYYY-MM) for ordering, if it has one: a Path stop's start. */
function itemDate(item: Item): string | undefined {
  switch (item.collection) {
    case 'path':
      return item.entry.data.start;
    case 'hobbies':
      return undefined;
    default:
      return item.entry.data.date;
  }
}

async function readItems(): Promise<Item[]> {
  const [statsEntry, activities, research, projects, hobbies, learning, writing, path] = await Promise.all([
    getEntry('hobbyStats', 'stats'),
    getCollection('activities'),
    getCollection('research'),
    getCollection('projects'),
    getCollection('hobbies'),
    getCollection('learning'),
    getCollection('writing', (e) => !e.data.draft),
    getCollection('path'),
  ]);
  if (!statsEntry) throw new Error('src/content/hobby-stats.json is missing');
  const stats = statsEntry.data;
  activities.sort((a, b) => b.data.date.localeCompare(a.data.date));
  return [
    ...research.map((entry) => ({ collection: 'research' as const, entry })),
    ...projects.map((entry) => ({ collection: 'projects' as const, entry })),
    ...hobbies.map((entry) => ({
      collection: 'hobbies' as const,
      entry,
      stats,
      activities: activities.filter((a) => a.data.hobby === entry.id),
    })),
    ...learning.map((entry) => ({ collection: 'learning' as const, entry })),
    ...writing.map((entry) => ({ collection: 'writing' as const, entry })),
    ...path.map((entry) => ({ collection: 'path' as const, entry })),
  ];
}

/** An item's chosen place in its section, if it has one; the rest come after. */
const itemOrder = (item: Item) => (item.collection === 'path' ? undefined : item.entry.data.order) ?? Infinity;

/** sky.yaml's constellations in the sections' order (constellationIds): the loader sorts by id. */
async function readConstellations(): Promise<Record<string, Constellation>> {
  const entries = await getCollection('sky');
  const rank = (id: string) => constellationIds.indexOf(id as ConstellationId);
  return Object.fromEntries(entries.sort((a, b) => rank(a.id) - rank(b.id)).map((e) => [e.id, e.data]));
}

async function readSky(): Promise<SkyLayout> {
  const [all, constellations] = await Promise.all([loadItems(), readConstellations()]);
  const entries: SkyEntry[] = [];
  const stops = [];
  for (const item of all) {
    if (item.collection === 'path') {
      const d = item.entry.data;
      stops.push({ id: item.entry.id, organisation: d.organisation, role: d.role, start: d.start, minor: d.minor });
      continue;
    }
    const d = item.entry.data;
    entries.push({
      id: item.entry.id,
      title: d.title,
      summary: d.summary ?? '',
      href: itemHref(item.collection, item.entry.id),
      constellation: d.constellation,
      status: d.status,
      magnitude: d.magnitude,
      skyPosition: d.skyPosition,
      date: itemDate(item),
    });
  }
  return layoutSky(constellations, [...entries, ...pathEntries(stops)]);
}

async function readSections(): Promise<Section[]> {
  const [all, constellations, layout] = await Promise.all([loadItems(), readConstellations(), loadSky()]);
  // A section exists when its constellation is drawn: the layout's labels are exactly those.
  const drawn = new Set(layout.labels.map((l) => l.id));
  const x = new Map(layout.stars.map((s) => [s.href, s.x]));
  return Object.entries(constellations)
    .filter(([id]) => drawn.has(id))
    .map(([id, c]) => ({
      id: id as ConstellationId,
      label: c.label,
      description: c.description,
      // Chosen places first (order), then newest first; undated items (hobbies) as they sit in the sky, left to right.
      items: all
        .filter((i) => i.collection === id)
        .sort(
          (a, b) =>
            // Two items without a place are equal: Infinity - Infinity is NaN, which is falsy.
            itemOrder(a) - itemOrder(b) ||
            (itemDate(b) ?? '').localeCompare(itemDate(a) ?? '') ||
            (x.get(itemHref(a.collection, a.entry.id)) ?? 0) - (x.get(itemHref(b.collection, b.entry.id)) ?? 0),
        ),
    }));
}
