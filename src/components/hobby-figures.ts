/**
 * The figures on the Hobbies pages (BW-1), from hobby-stats.json: all-time, and the newest year on
 * its own (so 2027 takes over from 2026 with its first activity). Pure, so Vitest can check it.
 */
import type { HobbyStats, Site } from '../content/schemas';

export interface Figure {
  label: string;
  value: string;
}

/** A titled group of figures, e.g. "All time" or "2026". */
export interface FigureGroup {
  title: string;
  metrics: Figure[];
}

type Totals = HobbyStats['hobbies'][string];

const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const tenths = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "34.4 km"; whole kilometres from 100 up ("1,175 km"). */
export const formatKm = (km: number) => `${(km >= 100 ? whole : tenths).format(km)} km`;
export const formatM = (m: number) => `${whole.format(m)} m`;

/** The newest year, if this hobby has anything in it. */
function newest(stats: HobbyStats, id: string): { year: string; totals: Totals } | undefined {
  const year = Object.keys(stats.years).sort().at(-1);
  const totals = year === undefined ? undefined : stats.years[year]?.[id];
  return year !== undefined && totals ? { year, totals } : undefined;
}

/** A hobby's groups of figures; none for a hobby without stats (Spanish). One that began in the
 * newest year has that year alone, as its all-time figures would be the same. */
export function hobbyFigures(copy: Site['hobbies'], stats: HobbyStats, id: string): FigureGroup[] {
  const all = stats.hobbies[id];
  if (!all) return [];
  const metrics = (t: Totals): Figure[] => [
    { label: copy.count[id] ?? '', value: whole.format(t.count) },
    { label: copy.distance, value: formatKm(t.distanceKm) },
    { label: copy.longest, value: formatKm(t.longestKm) },
    // Climb means nothing in a pool: time instead. By the all-time figure, so both groups match.
    all.climbM > 0 ? { label: copy.climb, value: formatM(t.climbM) } : { label: copy.time, value: `${whole.format(t.hours)} h` },
  ];
  const now = newest(stats, id);
  const groups: FigureGroup[] = [];
  if (now?.totals.count !== all.count) groups.push({ title: copy.allTime, metrics: metrics(all) });
  if (now) groups.push({ title: now.year, metrics: metrics(now.totals) });
  return groups;
}

/** A hobby's card on /hobbies: its all-time distance and count, and the newest year's distance. */
export function hobbyCard(copy: Site['hobbies'], stats: HobbyStats, id: string): { figure?: Figure; note?: string } {
  const all = stats.hobbies[id];
  if (!all) return {};
  const now = newest(stats, id);
  return {
    figure: { value: formatKm(all.distanceKm), label: `${whole.format(all.count)} ${copy.count[id] ?? ''}` },
    ...(now && now.totals.count !== all.count
      ? { note: copy.inYear.replace('{distance}', formatKm(now.totals.distanceKm)).replace('{year}', now.year) }
      : {}),
  };
}
