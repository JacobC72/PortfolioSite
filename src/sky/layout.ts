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
  constellation: string;
  kind: string;
  status: 'shipped' | 'forming';
  magnitude: number;
  skyPosition: readonly [number, number];
  /** YYYY-MM; orders the default lines. */
  date: string;
}

export interface SkyStar {
  id: string;
  title: string;
  constellation: string;
  kind: string;
  status: 'shipped' | 'forming';
  magnitude: number;
  x: number;
  y: number;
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
  id: string;
  label: string;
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
          constellation: id,
          kind: e.kind,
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
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
        .map((e) => e.id)
        .flatMap((sid, i, ids) => (i === 0 ? [] : [[ids[i - 1] ?? sid, sid] as [string, string]]));
    for (const [from, to] of pairs) {
      const a = byId.get(from);
      const b = byId.get(to);
      if (!a || !b) throw new Error(`sky.yaml: constellation "${id}" joins unknown star "${a ? to : from}"`);
      layout.lines.push({ constellation: id, from, to, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }

    layout.labels.push({ id, label: c.label, x: c.anchor[0], y: c.anchor[1] - c.size[1] / 2 - LABEL_GAP });
  }
  return layout;
}
